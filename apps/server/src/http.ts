import fs from "node:fs";
import { DomainError } from "@bauplaner/core";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import Fastify, { type FastifyRequest } from "fastify";
import { APP_VERSION, type Config } from "./config.ts";
import { timestamp } from "./fsUtil.ts";
import { createMcpServer } from "./mcp.ts";
import type { Bauplaner } from "./service.ts";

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

export async function createHttpServer(app: Bauplaner, config: Config) {
  const server = Fastify({
    logger: { level: process.env.BAUPLANER_LOG_LEVEL ?? "warn" },
    bodyLimit: 10 * MB,
  });
  await server.register(multipart);

  server.addHook("onRequest", async (request, reply) => {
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

  server.post<{ Params: { name: string } }>("/api/befehle/:name", async (request) =>
    app.execute(request.params.name, request.body, UI),
  );
  server.post<{ Params: { name: string } }>("/api/abfragen/:name", async (request) =>
    app.query(request.params.name, request.body),
  );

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

  server.get<{ Params: { hash: string } }>("/api/dateien/:hash", async (request, reply) => {
    const { info, path } = app.getFile(request.params.hash);
    const inline = INLINE_TYPES.has(info.mimeType);
    return reply
      .header("content-type", inline ? info.mimeType : "application/octet-stream")
      .header(
        "content-disposition",
        `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(info.name)}`,
      )
      .header("x-content-type-options", "nosniff")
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
    return app.restore(await app.saveUpload(part.file));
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
      const mcp = createMcpServer(app);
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
    await server.register(fastifyStatic, { root: config.webDir });
    // Direktaufrufe wie /positionen liefern die Web-App, die selbst weiterleitet.
    server.setNotFoundHandler((request, reply) => {
      const api = /^\/(api|mcp|health)(\/|\?|$)/.test(request.url);
      if (request.method !== "GET" || api) return reply.code(404).send({ fehler: "Nicht gefunden" });
      return reply.sendFile("index.html");
    });
  }
  return server;
}
