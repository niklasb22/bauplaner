import { z } from "zod";
import { chatDocuments, lastChatDay } from "../chat.ts";
import { berlinDate } from "../diary.ts";
import { DomainError } from "../errors.ts";
import { type Command, defineCommand } from "../registry.ts";
import type { State } from "../state.ts";
import { resolveContact, resolvePosition } from "../tree.ts";
import {
  assertNewVersion,
  contactRef,
  expectedVersion,
  positionRef,
  versionIndex,
  versionMove,
  versionNumber,
} from "./shared.ts";

const stream = (documentId: string) => `document-${documentId}`;
const title = z.string().trim().min(1).max(200);
const date = z.iso.date().describe("Datum des Dokuments im Format JJJJ-MM-TT");
const description = z.string().max(5000);
const positions = z.array(positionRef).describe("Positionen, zu denen das Dokument gehört");
const documentRef = z.string().describe("ID des Dokuments");

const planFlag = z.boolean().describe("Plan mit Fassungen (PDF oder Bild), z. B. ein Küchenplan");

function assertPlanFile(file: { mimeType: string }) {
  if (file.mimeType !== "application/pdf" && !file.mimeType.startsWith("image/")) {
    throw new DomainError("ungueltig", "Ein Plan muss ein PDF oder ein Bild sein.");
  }
}

const positionIds = (state: State, refs: string[]) => [
  ...new Set(refs.map((ref) => resolvePosition(state, ref, { includeHidden: true }).id)),
];

export function resolveDocument(state: State, id: string) {
  const document = state.documents.get(id);
  if (!document) throw new DomainError("nicht_gefunden", "Dokument nicht gefunden");
  return document;
}

const assertFile = (state: State, hash: string) => {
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
      "diesem Tag im Tagebuch. Ein WhatsApp-Export (Markdown) wird ein Chat, dessen Nachrichten an ihrem Tag " +
      "im Tagebuch und beim Kontakt erscheinen. Gibt es schon einen Chat mit demselben Partner, wird der " +
      "Export dessen neue Fassung.",
    input: z.object({
      datei: z.string().describe("Hash aus datei_hochladen"),
      titel: title.optional().describe("Ohne Angabe der Dateiname"),
      datum: date.optional(),
      beschreibung: description.optional(),
      positionen: positions.optional(),
      plan: planFlag.optional(),
    }),
    handle(state, input, { newId }) {
      const file = assertFile(state, input.datei);
      if (input.plan) assertPlanFile(file);
      const mail = state.mails.get(file.hash);
      if (mail) {
        const filed = [...state.documents.values()].find((d) => d.fileHash === file.hash && !d.archived);
        if (filed)
          throw new DomainError("ungueltig", `Diese E-Mail ist schon als „${filed.title}“ abgelegt.`);
      }
      const chat = state.chats.get(file.hash);
      if (chat) {
        // Ein neuerer Export desselben Chats ersetzt den bisherigen als neue Fassung.
        const same = chatDocuments(state).find(
          (c) => c.chat.title.toLocaleLowerCase("de") === chat.title.toLocaleLowerCase("de"),
        );
        if (same && !same.document.versions.some((v) => v.fileHash === file.hash)) {
          const date = input.datum ?? lastChatDay(chat) ?? berlinDate();
          return [
            {
              streamId: stream(same.document.id),
              type: "DocumentVersionAdded",
              data: {
                documentId: same.document.id,
                fileHash: file.hash,
                date,
                note: "Neuer Export",
                index: versionIndex(same.document.versions, date),
              },
            },
          ];
        }
      }
      const fallback = mail
        ? mail.subject
        : chat
          ? `WhatsApp: ${chat.title}`
          : file.name.replace(/\.[^.]{1,8}$/, "");
      const documentId = newId();
      return [
        {
          streamId: stream(documentId),
          type: "DocumentCreated",
          data: {
            documentId,
            title: input.titel ?? (fallback.trim().slice(0, 200) || "Dokument"),
            // Eine E-Mail gehört zu dem Tag, an dem sie geschrieben wurde.
            date:
              input.datum ??
              (chat && lastChatDay(chat)) ??
              berlinDate(mail?.sentAt ? new Date(mail.sentAt) : new Date()),
            description: input.beschreibung ?? "",
            positionIds: positionIds(state, input.positionen ?? []),
            fileHash: file.hash,
            ...(input.plan && { plan: true }),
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
      plan: planFlag.optional(),
      kontakte: z
        .array(contactRef)
        .max(20)
        .optional()
        .describe("Nur bei WhatsApp-Chats: zugehörige Kontakte. Leer: automatisch nach Name oder Nummer"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const document = resolveDocument(state, input.dokument);
      if (input.kontakte?.length && !state.chats.has(document.fileHash)) {
        throw new DomainError("ungueltig", "Kontakte lassen sich nur einem WhatsApp-Chat zuordnen.");
      }
      const wanted = {
        title: input.titel,
        date: input.datum,
        description: input.beschreibung,
        positionIds: input.positionen && positionIds(state, input.positionen),
        plan: input.plan,
        contactIds: input.kontakte && [
          ...new Set(input.kontakte.map((ref) => resolveContact(state, ref, { includeArchived: true }).id)),
        ],
      };
      if (input.plan) assertPlanFile(assertFile(state, document.fileHash));
      const changes = Object.fromEntries(
        Object.entries(wanted).filter(
          ([key, value]) =>
            value !== undefined &&
            JSON.stringify(value) !== JSON.stringify(document[key as keyof typeof wanted]),
        ),
      ) as {
        title?: string;
        date?: string;
        description?: string;
        positionIds?: string[];
        plan?: boolean;
        contactIds?: string[];
      };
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
  defineCommand({
    name: "dokument_neue_fassung",
    title: "Neue Fassung ablegen",
    description:
      "Legt eine neue Fassung eines Plans oder WhatsApp-Chats ab (beim Chat: ein neuerer Export, der den " +
      "bisherigen ganz ersetzt). Frühere bleiben abrufbar. Die Fassung wird nach Datum " +
      "einsortiert: Mit heutigem Datum wird sie die aktuelle, ein nachgereichter alter Stand landet an " +
      "seinem Platz. Die Änderung erscheint am angegebenen Tag im Tagebuch.",
    input: z.object({
      dokument: documentRef,
      datei: z.string().describe("Hash aus datei_hochladen"),
      aenderung: z.string().trim().max(500).optional().describe("Was sich geändert hat, bei Plänen nötig"),
      datum: date.optional().describe("Ohne Angabe heute, bei Chats der Tag der letzten Nachricht"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const document = resolveDocument(state, input.dokument);
      const file = assertFile(state, input.datei);
      const chat = state.chats.get(file.hash);
      if (state.chats.has(document.fileHash)) {
        if (!chat)
          throw new DomainError("ungueltig", "Die neue Fassung eines Chats muss ein WhatsApp-Export sein.");
      } else if (document.plan) {
        assertPlanFile(file);
        if (!input.aenderung) throw new DomainError("ungueltig", "Bitte angeben, was sich geändert hat.");
      } else {
        throw new DomainError("ungueltig", "Fassungen gibt es nur bei Plänen und Chats.");
      }
      assertNewVersion(document.versions, file.hash);
      const date = input.datum ?? (chat && lastChatDay(chat)) ?? berlinDate();
      return [
        {
          streamId: stream(document.id),
          type: "DocumentVersionAdded",
          data: {
            documentId: document.id,
            fileHash: file.hash,
            date,
            note: input.aenderung || (chat ? "Neuer Export" : ""),
            index: versionIndex(document.versions, date),
          },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "dokument_fassung_verschieben",
    title: "Fassung verschieben",
    description:
      "Ändert die Reihenfolge der Fassungen eines Plans oder Chats. Die letzte ist die aktuelle. Beispiel: fassung 3, " +
      "nach 1 macht die dritte Fassung zur ältesten.",
    input: z.object({
      dokument: documentRef,
      fassung: versionNumber.describe("Nummer der Fassung, 1 ist die älteste"),
      nach: versionNumber.describe("Neue Nummer"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const document = resolveDocument(state, input.dokument);
      const move = versionMove(document.versions.length, input.fassung, input.nach);
      if (!move) return [];
      return [
        {
          streamId: stream(document.id),
          type: "DocumentVersionMoved",
          data: { documentId: document.id, ...move },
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
