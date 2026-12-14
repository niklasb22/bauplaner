import fs from "node:fs";
import { DomainError, exportOptions } from "@bauplaner/core";
import compress from "@fastify/compress";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import Fastify, { type FastifyRequest } from "fastify";
import { APP_VERSION, type Config } from "./config.ts";
import { ExportService } from "./export/job.ts";
import { timestamp } from "./fsUtil.ts";
import { saveImage, THUMBNAIL_WIDTHS, type ThumbnailWidth, thumbnail } from "./images.ts";
import { looksLikeMail, MAX_MAIL, mailHtml, mailText, parseMail } from "./mail.ts";
import { createMcpServer } from "./mcp.ts";
import type { Bauplaner } from "./service.ts";
import { buildInfo } from "./version.ts";
import type { WeatherService } from "./weather.ts";

const STATUS = { ungueltig: 400, nicht_gefunden: 404, konflikt: 409 } as const;
const INLINE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]);
const UI = { source: "ui" } as const;
const MB = 1024 * 1024;

/**
 * Die App hat keinen Login. Deshalb wird wenigstens verhindert, dass eine fremde Webseite im Browser
 * des Nutzers Anfragen an die App schickt (CSRF).
 */
function isForeignRequest(request: FastifyRequest, allowedHosts: string[]): boolean {
  const host = (request.headers.host ?? "").toLowerCase();
  if (allowedHosts.length > 0 && !allowedHosts.includes(host)) return true;
  const site = request.headers["sec-fetch-site"];
  if (site !== undefined) return site !== "same-origin" && site !== "none" && request.method !== "GET";
  const origin = request.headers.origin;
  if (origin === undefined) return false;
  return URL.parse(origin)?.host.toLowerCase() !== host;
}

export async function createHttpServer(app: Bauplaner, config: Config, weather: WeatherService) {
  const server = Fastify({
    logger: { level: process.env.BAUPLANER_LOG_LEVEL ?? "warn" },
    bodyLimit: 10 * MB,
  });
  await server.register(multipart);
  // Unterwegs zählt jedes Byte. Bilder, PDFs und Backups sind schon komprimiert und bleiben, wie sie sind.
  await server.register(compress, { global: true });

  server.addHook("onRequest", async (request, reply) => {
    // Der Healthcheck im Container fragt 127.0.0.1 an; /health verrät nichts außer der Version.
    if (request.url === "/health") return;
    if (isForeignRequest(request, config.allowedHosts)) {
      return reply.code(403).send({ fehler: "Anfrage von fremder Herkunft abgelehnt" });
    }
  });

  server.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    if (error instanceof DomainError) return reply.code(STATUS[error.code]).send({ fehler: error.message });
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ fehler: error.message });
    }
    request.log.error(error);
    return reply.code(500).send({ fehler: "Interner Fehler" });
  });

  server.get("/health", async () => ({ status: "ok", version: APP_VERSION }));
  const info = buildInfo();
  server.get("/api/version", async () => info);
  server.get("/api/statistik", async () => app.statistics());

  server.post<{ Params: { name: string } }>("/api/befehle/:name", async (request) =>
    app.execute(request.params.name, request.body, UI),
  );
  server.post<{ Params: { name: string } }>("/api/abfragen/:name", async (request) =>
    app.query(request.params.name, request.body),
  );
  server.get<{ Querystring: { q?: string } }>("/api/suche", async (request) => ({
    treffer: await app.search(String(request.query.q ?? "").slice(0, 200)),
  }));

  server.post("/api/dateien", async (request) => {
    const part = await request.file({ limits: { fileSize: 200 * MB, files: 1 }, throwFileSizeLimit: false });
    if (!part) throw new DomainError("ungueltig", "Keine Datei übertragen");
    return app.addFile(
      {
        stream: part.file,
        name: part.filename,
        mimeType: part.mimetype,
        isTruncated: () => part.file.truncated,
      },
      UI,
    );
  });

  server.get<{ Params: { hash: string }; Querystring: { breite?: string } }>(
    "/api/dateien/:hash",
    async (request, reply) => {
      const { info, path } = app.getFile(request.params.hash);
      const width = Number(request.query.breite) as ThumbnailWidth;
      const preview = THUMBNAIL_WIDTHS.includes(width) ? await thumbnail(app, info.hash, width) : null;
      const type = preview ? "image/jpeg" : info.mimeType;
      const inline = INLINE_TYPES.has(type);
      return (
        reply
          .header("content-type", inline ? type : "application/octet-stream")
          .header(
            "content-disposition",
            `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(info.name)}`,
          )
          .header("x-content-type-options", "nosniff")
          // Der Inhalt zu einer Prüfsumme ändert sich nie.
          .header("cache-control", "private, max-age=31536000, immutable")
          .send(fs.createReadStream(preview ?? path))
      );
    },
  );

  const readMail = async (hash: string) => {
    const { info, path } = app.getFile(hash);
    if (!looksLikeMail(info.name, info.mimeType) || info.size > MAX_MAIL) {
      throw new DomainError("nicht_gefunden", "Das ist keine E-Mail.");
    }
    return parseMail(path);
  };
  server.get<{ Params: { hash: string } }>("/api/mails/:hash", async (request) => {
    const mail = await readMail(request.params.hash);
    return {
      text: mailText(mail),
      html: mailHtml(mail),
      anhaenge: mail.attachments.map((a, nummer) => ({
        nummer,
        name: a.filename || `Anhang ${nummer + 1}`,
        mimeType: a.mimeType,
        groesse: (a.content as ArrayBuffer).byteLength,
      })),
    };
  });
  server.get<{ Params: { hash: string; nummer: string } }>(
    "/api/mails/:hash/anhang/:nummer",
    async (request, reply) => {
      const attachment = (await readMail(request.params.hash)).attachments[Number(request.params.nummer)];
      if (!attachment) throw new DomainError("nicht_gefunden", "Anhang nicht gefunden");
      // Anhänge stammen von außen: Nur Bilder und PDF werden angezeigt, alles andere gespeichert.
      const inline = INLINE_TYPES.has(attachment.mimeType);
      const name = encodeURIComponent(attachment.filename || "anhang");
      return reply
        .header("content-type", inline ? attachment.mimeType : "application/octet-stream")
        .header("content-disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${name}`)
        .header("x-content-type-options", "nosniff")
        .send(Buffer.from(attachment.content as ArrayBuffer));
    },
  );

  server.post<{ Querystring: { modus?: string } }>("/api/bilder", async (request) => {
    const part = await request.file({ limits: { fileSize: 100 * MB, files: 1 }, throwFileSizeLimit: false });
    if (!part) throw new DomainError("ungueltig", "Keine Datei übertragen");
    const mode = request.query.modus === "original" ? "original" : "verkleinert";
    const upload = { source: part.file, name: part.filename, isTruncated: () => part.file.truncated };
    return saveImage(app, upload, mode, UI);
  });

  server.get<{ Querystring: { name?: string } }>("/api/orte", async (request) =>
    weather.search(request.query.name ?? ""),
  );
  server.post<{ Params: { date: string } }>("/api/wetter/:date/abrufen", async (request) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(request.params.date)) {
      throw new DomainError("ungueltig", "Ungültiges Datum");
    }
    return weather.fetchNow(request.params.date, UI);
  });

  const exports = new ExportService(app, config.chromiumPath);
  server.post("/api/export", async (request) => {
    const options = exportOptions.safeParse(request.body);
    if (!options.success) throw new DomainError("ungueltig", "Ungültige Exportoptionen");
    return exports.start(options.data);
  });
  server.get<{ Params: { id: string } }>("/api/export/:id", async (request) =>
    exports.status(request.params.id),
  );
  server.get<{ Params: { id: string } }>("/api/export/:id/datei", async (request, reply) => {
    const { path, name } = exports.result(request.params.id);
    return reply
      .header("content-type", "application/pdf")
      .header("content-disposition", `attachment; filename="${name}"`)
      .send(fs.createReadStream(path));
  });

  server.get("/api/backup", async (_request, reply) => {
    const stream = await app.backupStream();
    return reply
      .header("content-type", "application/zip")
      .header("content-disposition", `attachment; filename="bauplaner-${timestamp()}.zip"`)
      .send(stream);
  });

  server.post("/api/wiederherstellen", async (request) => {
    const part = await request.file({ limits: { fileSize: 50 * 1024 * MB, files: 1 } });
    if (!part) throw new DomainError("ungueltig", "Keine Datei übertragen");
    return app.restore(await app.saveTemp(part.file));
  });

  // Server-Sent Events: offene Ansichten erfahren, dass sich etwas geändert hat.
  const streams = new Set<() => void>();
  server.get("/api/events", (request, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      "x-accel-buffering": "no",
    });
    reply.raw.write(": verbunden\n\n");
    const unsubscribe = app.onChange((seq) => reply.raw.write(`data: ${seq}\n\n`));
    const heartbeat = setInterval(() => reply.raw.write(": ping\n\n"), 25_000);
    const end = () => {
      clearInterval(heartbeat);
      unsubscribe();
      streams.delete(end);
      reply.raw.end();
    };
    streams.add(end);
    request.raw.on("close", end);
  });
  server.addHook("preClose", async () => {
    for (const end of streams) end();
  });

  // MCP über Streamable HTTP, zustandslos: je Anfrage ein eigener Server.
  server.route({
    method: ["GET", "POST", "DELETE"],
    url: "/mcp",
    bodyLimit: 30 * MB,
    handler: async (request, reply) => {
      if (request.method !== "POST") return reply.code(405).header("allow", "POST").send();
      const mcp = createMcpServer(app, weather);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      reply.hijack();
      reply.raw.on("close", () => void mcp.close());
      await mcp.connect(transport);
      await transport.handleRequest(request.raw, reply.raw, request.body);
    },
  });

  if (fs.existsSync(config.webDir)) {
    await server.register(fastifyStatic, {
      root: config.webDir,
      // Die Dateinamen unter assets/ enthalten eine Prüfsumme, ihr Inhalt ändert sich nie.
      setHeaders: (reply, file) => {
        if (/[\\/]assets[\\/]/.test(file))
          reply.header("cache-control", "public, max-age=31536000, immutable");
      },
    });
    // Direktaufrufe wie /positionen liefern die Web-App, die selbst weiterleitet.
    server.setNotFoundHandler((request, reply) => {
      const api = /^\/(api|mcp|health)(\/|\?|$)/.test(request.url);
      if (request.method !== "GET" || api) return reply.code(404).send({ fehler: "Nicht gefunden" });
      return reply.sendFile("index.html");
    });
  }
  return server;
}
