import fsp from "node:fs/promises";
import { Readable } from "node:stream";
import { commands, DomainError, queries } from "@bauplaner/core";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { APP_VERSION } from "./config.ts";
import { saveImage, thumbnail } from "./images.ts";
import { looksLikeMail, MAX_MAIL, mailText, parseMail } from "./mail.ts";
import { extractPdfText } from "./pdfText.ts";
import type { Bauplaner } from "./service.ts";
import type { WeatherService } from "./weather.ts";

const text = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });

async function run(task: () => unknown) {
  try {
    return text(await task());
  } catch (error) {
    if (!(error instanceof DomainError)) console.error(error);
    const message = error instanceof DomainError ? error.message : "Interner Fehler";
    return { ...text({ fehler: message }), isError: true };
  }
}

/** Erzeugt die MCP-Werkzeuge aus derselben Registry wie die REST-Routen. */
export function createMcpServer(app: Bauplaner, weather: WeatherService): McpServer {
  const server = new McpServer({ name: "bauplaner", version: APP_VERSION });
  for (const command of commands) {
    server.registerTool(
      command.name,
      { title: command.title, description: command.description, inputSchema: command.input.shape },
      async (input: unknown) => run(() => app.execute(command.name, input, { source: "mcp" })),
    );
  }
  for (const query of queries) {
    server.registerTool(
      query.name,
      {
        title: query.title,
        description: query.description,
        inputSchema: query.input.shape,
        annotations: { readOnlyHint: true },
      },
      async (input: unknown) => run(() => app.query(query.name, input)),
    );
  }
  registerExtraTools(server, app, weather);
  return server;
}

const MAX_UPLOAD = 20 * 1024 * 1024;
const MAX_PDF = 100 * 1024 * 1024;
const MCP = { source: "mcp" } as const;

/** Werkzeuge mit Dateien oder Netzzugriff, die nicht in die synchrone Registry passen. */
function registerExtraTools(server: McpServer, app: Bauplaner, weather: WeatherService) {
  server.registerTool(
    "datei_hochladen",
    {
      title: "Datei hochladen",
      description:
        "Speichert ein Bild oder eine Datei und liefert den Hash. Bilder danach im Markdown mit " +
        "![Beschreibung](file:HASH) einbinden. Große Dateien besser per HTTP an /api/bilder " +
        "(Feld 'datei') bzw. /api/dateien senden. Nennt 'dokumente' Einträge, ist genau dieser Inhalt " +
        "schon abgelegt. Je nach art mit [Titel](doc:ID), [Titel](angebot:ID) oder [Titel](rechnung:ID) darauf verweisen.",
      inputSchema: {
        name: z.string().min(1).max(200),
        mimeType: z.string().min(1),
        inhaltBase64: z.string().min(1),
        verkleinern: z.boolean().optional().describe("Bilder auf 2560 px verkleinern (Standard: ja)"),
      },
    },
    async (input) =>
      run(async () => {
        const data = Buffer.from(input.inhaltBase64, "base64");
        if (data.length > MAX_UPLOAD) throw new DomainError("ungueltig", "Die Datei ist größer als 20 MB.");
        const source = Readable.from([data]);
        if (!input.mimeType.startsWith("image/")) {
          return app.addFile({ stream: source, name: input.name, mimeType: input.mimeType }, MCP);
        }
        const mode = input.verkleinern === false ? "original" : "verkleinert";
        return saveImage(app, { source, name: input.name }, mode, MCP);
      }),
  );
  server.registerTool(
    "datei_lesen",
    {
      title: "Datei lesen",
      description:
        "Liefert ein gespeichertes Bild (verkleinert), den Text eines PDFs (z. B. einer Rechnung) oder einer " +
        "E-Mail oder den Inhalt einer Textdatei.",
      inputSchema: { hash: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ hash }) => {
      try {
        const { info, path } = app.getFile(hash);
        const preview = await thumbnail(app, hash, 1200);
        if (preview) {
          const data = (await fsp.readFile(preview)).toString("base64");
          return { content: [{ type: "image" as const, data, mimeType: "image/jpeg" }] };
        }
        if (looksLikeMail(info.name, info.mimeType) && info.size <= MAX_MAIL) {
          const mail = await parseMail(path);
          const head = [
            `Von: ${mail.from?.name ?? ""} <${mail.from?.address ?? ""}>`,
            `Betreff: ${mail.subject ?? ""}`,
            `Datum: ${mail.date ?? ""}`,
            `Anhänge: ${mail.attachments.map((a) => a.filename).join(", ") || "keine"}`,
          ];
          return { content: [{ type: "text" as const, text: `${head.join("\n")}\n\n${mailText(mail)}` }] };
        }
        if (info.mimeType === "application/pdf" && info.size <= MAX_PDF) {
          return { content: [{ type: "text" as const, text: await extractPdfText(path) }] };
        }
        if (info.mimeType.startsWith("text/") && info.size <= MAX_UPLOAD) {
          return { content: [{ type: "text" as const, text: await fsp.readFile(path, "utf8") }] };
        }
        return text({ ...info, hinweis: "Der Inhalt dieses Dateityps kann noch nicht gelesen werden." });
      } catch (error) {
        return run(() => {
          throw error;
        });
      }
    },
  );
  server.registerTool(
    "alles_suchen",
    {
      title: "Suchen",
      description:
        "Volltextsuche über Positionen, Kontakte, Dokumente samt Text von PDFs und E-Mails, WhatsApp-Chats, " +
        "Angebote, Rechnungen, Tagebuch, Gesprächsnotizen, Wissen und Aufgaben. Verzeiht Tippfehler und " +
        "findet Wortanfänge. Liefert Art, ID und einen Auszug; Einzelheiten dann über die passende Abfrage.",
      inputSchema: { anfrage: z.string().min(2).max(200) },
      annotations: { readOnlyHint: true },
    },
    async ({ anfrage }) => {
      try {
        const hits = await app.search(anfrage);
        const flat = (parts: { text: string }[]) => parts.map((p) => p.text).join("");
        return text(
          hits.map((h) => ({
            art: h.art,
            id: h.id,
            titel: flat(h.titel),
            untertitel: h.untertitel,
            auszug: flat(h.auszug),
            ...(h.datum && { datum: h.datum }),
          })),
        );
      } catch (error) {
        return run(() => {
          throw error;
        });
      }
    },
  );
  server.registerTool(
    "statistik_lesen",
    {
      title: "Statistik lesen",
      description: "Liefert die Zahl der Einträge je Bereich und den belegten Speicher je Bestandteil.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const statistics = await app.statistics();
      return run(() => statistics);
    },
  );
  server.registerTool(
    "wetter_abrufen",
    {
      title: "Wetter neu abrufen",
      description: "Lädt das Wetter eines Tages neu vom Wetterdienst, auch über Korrekturen hinweg.",
      inputSchema: { datum: z.iso.date() },
    },
    async ({ datum }) => run(() => weather.fetchNow(datum, MCP)),
  );
  server.registerTool(
    "ort_suchen",
    {
      title: "Ort suchen",
      description: "Findet Koordinaten zu einem Ortsnamen, für den Baustellenort in einstellungen_aendern.",
      inputSchema: { name: z.string().min(2) },
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => run(() => weather.search(name)),
  );
}
