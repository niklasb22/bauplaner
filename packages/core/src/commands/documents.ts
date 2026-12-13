import { z } from "zod";
import { berlinDate } from "../diary.ts";
import { DomainError } from "../errors.ts";
import { type Command, defineCommand } from "../registry.ts";
import type { State } from "../state.ts";
import { resolvePosition } from "../tree.ts";
import { expectedVersion, positionRef } from "./shared.ts";

const stream = (documentId: string) => `document-${documentId}`;
const title = z.string().trim().min(1).max(200);
const date = z.iso.date().describe("Datum des Dokuments im Format JJJJ-MM-TT");
const description = z.string().max(5000);
const positions = z.array(positionRef).describe("Positionen, zu denen das Dokument gehört");
const documentRef = z.string().describe("ID des Dokuments");

const positionIds = (state: State, refs: string[]) => [
  ...new Set(refs.map((ref) => resolvePosition(state, ref, { includeHidden: true }).id)),
];

export function resolveDocument(state: State, id: string) {
  const document = state.documents.get(id);
  if (!document) throw new DomainError("nicht_gefunden", "Dokument nicht gefunden");
  return document;
}

export const assertFile = (state: State, hash: string) => {
  const file = state.files.get(hash);
  if (!file) throw new DomainError("nicht_gefunden", "Datei nicht gefunden. Zuerst datei_hochladen.");
  return file;
};

export const documentCommands: Command[] = [
  defineCommand({
    name: "dokument_erfassen",
    title: "Dokument erfassen",
    description:
      "Legt eine hochgeladene Datei als Dokument ab. Im Markdown verweist [Titel](doc:DOKUMENT-ID) darauf. " +
      "Bei E-Mails (.eml) Titel und Datum weglassen, dann gelten Betreff und Sendetag; sie erscheinen an " +
      "diesem Tag im Tagebuch.",
    input: z.object({
      datei: z.string().describe("Hash aus datei_hochladen"),
      titel: title.optional().describe("Ohne Angabe der Dateiname"),
      datum: date.optional(),
      beschreibung: description.optional(),
      positionen: positions.optional(),
    }),
    handle(state, input, { newId }) {
      const file = assertFile(state, input.datei);
      const mail = state.mails.get(file.hash);
      if (mail) {
        const filed = [...state.documents.values()].find((d) => d.fileHash === file.hash && !d.archived);
        if (filed)
          throw new DomainError("ungueltig", `Diese E-Mail ist schon als „${filed.title}“ abgelegt.`);
      }
      const fallback = mail ? mail.subject : file.name.replace(/\.[^.]{1,8}$/, "");
      const documentId = newId();
      return [
        {
          streamId: stream(documentId),
          type: "DocumentCreated",
          data: {
            documentId,
            title: input.titel ?? (fallback.trim().slice(0, 200) || "Dokument"),
            // Eine E-Mail gehört zu dem Tag, an dem sie geschrieben wurde.
            date: input.datum ?? berlinDate(mail?.sentAt ? new Date(mail.sentAt) : new Date()),
            description: input.beschreibung ?? "",
            positionIds: positionIds(state, input.positionen ?? []),
            fileHash: file.hash,
          },
        },
      ];
    },
  }),
  defineCommand({
    name: "dokument_aendern",
    title: "Dokument ändern",
    description: "Ändert Titel, Datum, Beschreibung oder Zuordnung eines Dokuments.",
    input: z.object({
      dokument: documentRef,
      titel: title.optional(),
      datum: date.optional(),
      beschreibung: description.optional(),
      positionen: positions.optional().describe("Ersetzt die bisherige Zuordnung"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const document = resolveDocument(state, input.dokument);
      const wanted = {
        title: input.titel,
        date: input.datum,
        description: input.beschreibung,
        positionIds: input.positionen && positionIds(state, input.positionen),
      };
      const changes = Object.fromEntries(
        Object.entries(wanted).filter(
          ([key, value]) =>
            value !== undefined &&
            JSON.stringify(value) !== JSON.stringify(document[key as keyof typeof wanted]),
        ),
      ) as { title?: string; date?: string; description?: string; positionIds?: string[] };
      if (Object.keys(changes).length === 0) return [];
      return [
        {
          streamId: stream(document.id),
          type: "DocumentChanged",
          data: { documentId: document.id, ...changes },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  ...[true, false].map((archive) =>
    defineCommand({
      name: `dokument_${archive ? "archivieren" : "wiederherstellen"}`,
      title: `Dokument ${archive ? "archivieren" : "wiederherstellen"}`,
      description: archive
        ? "Blendet ein Dokument aus. Nichts wird gelöscht, Verweise bleiben erhalten."
        : "Holt ein archiviertes Dokument zurück.",
      input: z.object({ dokument: documentRef, erwarteteVersion: expectedVersion }),
      handle(state, input) {
        const document = resolveDocument(state, input.dokument);
        if (document.archived === archive) return [];
        return [
          {
            streamId: stream(document.id),
            type: archive ? "DocumentArchived" : "DocumentRestored",
            data: { documentId: document.id },
            expectedVersion: input.erwarteteVersion,
          },
        ];
      },
    }),
  ),
];
