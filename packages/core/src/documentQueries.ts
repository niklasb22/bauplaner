import { z } from "zod";
import { resolveDocument } from "./commands/documents.ts";
import { positionRef } from "./commands/shared.ts";
import { type DiaryHit, mentionsOf } from "./diary.ts";
import { formatCents } from "./money.ts";
import type { ReferenceKind } from "./references.ts";
import { defineQuery, type Query } from "./registry.ts";
import { standFields } from "./stand.ts";
import type { Document, State } from "./state.ts";
import { isHidden, positionPath, resolvePosition } from "./tree.ts";

export interface DocumentInfo {
  id: string;
  titel: string;
  datum: string;
  beschreibung: string;
  positionen: { id: string; pfad: string }[];
  datei: { hash: string; name: string; mimeType: string; groesse: number };
  archiviert: boolean;
  version: number;
}

export interface DocumentDetail extends DocumentInfo {
  erwaehnungen: DiaryHit[];
}

/** Etwas, worauf ein Text verweisen kann. */
export interface ReferenceTarget {
  art: ReferenceKind;
  id: string;
  name: string;
  detail: string;
  /** Bei Angeboten die Position, unter der sie zu finden sind. */
  positionId?: string;
  archiviert: boolean;
}

export const documentInfo = (state: State, document: Document): DocumentInfo => {
  const file = state.files.get(document.fileHash);
  return {
    id: document.id,
    titel: document.title,
    datum: document.date,
    beschreibung: document.description,
    positionen: document.positionIds.flatMap((id) => {
      const position = state.positions.get(id);
      return position ? [{ id, pfad: positionPath(state, position) }] : [];
    }),
    datei: {
      hash: document.fileHash,
      name: file?.name ?? "?",
      mimeType: file?.mimeType ?? "application/octet-stream",
      groesse: file?.size ?? 0,
    },
    archiviert: document.archived,
    version: state.streamVersions.get(`document-${document.id}`) ?? 0,
  };
};

export function referenceTargets(state: State): ReferenceTarget[] {
  const contact = (id: string) => state.contacts.get(id)?.name ?? "?";
  const day = (iso: string | null) => (iso ? iso.split("-").reverse().join(".") : "");
  return [
    ...[...state.positions.values()].map((p) => ({
      art: "pos" as const,
      id: p.id,
      name: p.name,
      detail: positionPath(state, p),
      archiviert: isHidden(state, p),
    })),
    ...[...state.documents.values()].map((d) => ({
      art: "doc" as const,
      id: d.id,
      name: d.title,
      detail: `Dokument vom ${day(d.date)}`,
      archiviert: d.archived,
    })),
    ...[...state.invoices.values()].map((i) => ({
      art: "rechnung" as const,
      id: i.id,
      name: `Rechnung ${contact(i.contactId)}${i.number ? ` ${i.number}` : ""}`,
      detail: [formatCents(i.amountCents), day(i.date)].filter(Boolean).join(", "),
      archiviert: i.archived,
    })),
    ...[...state.offers.values()].map((o) => {
      const position = state.positions.get(o.positionId);
      return {
        art: "angebot" as const,
        id: o.id,
        name: `Angebot ${contact(o.contactId)}${position ? ` für ${position.name}` : ""}`,
        detail: `${formatCents(o.amountCents)}, ${day(o.date)}`,
        positionId: o.positionId,
        archiviert: o.archived,
      };
    }),
  ];
}

export const documentQueries: Query[] = [
  defineQuery({
    name: "dokumente_lesen",
    title: "Dokumente auflisten",
    description: "Liefert die Dokumente, neueste zuerst.",
    historic: true,
    input: z.object({
      position: positionRef.optional().describe("Nur Dokumente dieser Position"),
      mitArchivierten: z.boolean().default(false),
      ...standFields,
    }),
    run({ state }, input): DocumentInfo[] {
      const position = input.position && resolvePosition(state, input.position, { includeHidden: true }).id;
      return [...state.documents.values()]
        .filter(
          (d) => (input.mitArchivierten || !d.archived) && (!position || d.positionIds.includes(position)),
        )
        .map((d) => documentInfo(state, d))
        .sort((a, b) => b.datum.localeCompare(a.datum) || a.titel.localeCompare(b.titel, "de"));
    },
  }),
  defineQuery({
    name: "dokument_lesen",
    title: "Dokument lesen",
    description: "Liefert ein Dokument mit den Stellen im Tagebuch, die darauf verweisen.",
    historic: true,
    input: z.object({ dokument: z.string().describe("ID des Dokuments"), ...standFields }),
    run({ state }, input): DocumentDetail {
      const document = resolveDocument(state, input.dokument);
      return { ...documentInfo(state, document), erwaehnungen: mentionsOf(state, "doc", document.id) };
    },
  }),
  defineQuery({
    name: "verweise_lesen",
    title: "Verweisziele auflisten",
    description:
      "Liefert alles, worauf ein Markdown-Text verweisen kann, als [Name](art:ID): Positionen (pos), " +
      "Dokumente (doc), Rechnungen (rechnung) und Angebote (angebot).",
    historic: true,
    input: z.object({ ...standFields }),
    run: ({ state }): ReferenceTarget[] => referenceTargets(state),
  }),
];
