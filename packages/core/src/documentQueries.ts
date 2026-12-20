import { z } from "zod";
import { type ChatInfo, type ChatMessageInfo, chatInfo, chatMessageInfo } from "./chat.ts";
import { resolveDocument } from "./commands/documents.ts";
import { positionRef } from "./commands/shared.ts";
import { type DiaryHit, mentionsOf } from "./diary.ts";
import { baseSubject, contactsOfMail, mailThreads } from "./mail.ts";
import { formatCents } from "./money.ts";
import { allTasks } from "./paymentTasks.ts";
import type { ReferenceKind } from "./references.ts";
import { defineQuery, type Query } from "./registry.ts";
import { standFields } from "./stand.ts";
import type { Document, Invoice, Mail, Offer, State } from "./state.ts";
import { isHidden, positionPath, resolvePosition } from "./tree.ts";
import { pagesMentioning, type WikiLink, wikiHidden, wikiPath } from "./wiki.ts";

export interface DocumentInfo {
  id: string;
  titel: string;
  datum: string;
  beschreibung: string;
  positionen: { id: string; pfad: string }[];
  datei: { hash: string; name: string; mimeType: string; groesse: number };
  plan: boolean;
  /** Älteste zuerst. */
  fassungen: Fassung[];
  /** Nur bei E-Mails. */
  mail: MailInfo | null;
  /** Nur bei WhatsApp-Chats, aus der aktuellen Fassung. */
  chat: ChatInfo | null;
  archiviert: boolean;
  version: number;
}

export interface Fassung {
  nummer: number;
  datum: string;
  aenderung: string;
  datei: DocumentInfo["datei"];
}

export interface MailInfo {
  von: string;
  an: string[];
  kopie: string[];
  betreff: string;
  gesendet: string | null;
  /** Kontakte mit einer der Adressen. */
  kontakte: { id: string; name: string }[];
}

export interface MailEntry extends MailInfo {
  dokumentId: string;
  titel: string;
  datum: string;
  hash: string;
}

export interface MailThread {
  id: string;
  betreff: string;
  /** Datum der jüngsten Mail. */
  datum: string;
  /** Älteste zuerst. */
  mails: MailEntry[];
}

export interface DocumentDetail extends DocumentInfo {
  /** Bei Chats alle Nachrichten der aktuellen Fassung, älteste zuerst. */
  nachrichten: ChatMessageInfo[];
  erwaehnungen: DiaryHit[];
  wissen: WikiLink[];
  /** Die übrigen Mails desselben Verlaufs samt dieser, älteste zuerst. */
  verlauf: MailEntry[];
}

const mailInfo = (state: State, mail: Mail): MailInfo => ({
  kontakte: contactsOfMail(state, mail).map((c) => ({ id: c.id, name: c.name })),
  von: mail.from,
  an: mail.to,
  kopie: mail.cc,
  betreff: mail.subject,
  gesendet: mail.sentAt,
});

/** Ein Dokument, eine Rechnung oder ein Angebot mit derselben Datei. */
export interface FileDocument {
  art: "doc" | "angebot" | "rechnung";
  id: string;
  titel: string;
  datum: string | null;
  plan: boolean;
  /** Nummer der Fassung, wenn die Datei nicht die aktuelle ist. */
  fruehereFassung: number | null;
}

/**
 * Nicht archivierte Dokumente, Rechnungen und Angebote mit genau diesem Inhalt, als aktuelle oder frühere Fassung.
 * Der Name zählt nicht.
 */
export function documentsWithFile(state: State, hash: string): FileDocument[] {
  const found = (
    item: { fileHash: string; versions: { fileHash: string }[] },
    entry: Omit<FileDocument, "fruehereFassung">,
  ): FileDocument[] => {
    const index = item.versions.findLastIndex((v) => v.fileHash === hash);
    if (item.fileHash !== hash && index < 0) return [];
    return [{ ...entry, fruehereFassung: item.fileHash === hash ? null : index + 1 }];
  };
  return [
    ...[...state.documents.values()]
      .filter((d) => !d.archived)
      .flatMap((d) => found(d, { art: "doc", id: d.id, titel: d.title, datum: d.date, plan: d.plan })),
    ...[...state.offers.values()]
      .filter((o) => !o.archived)
      .flatMap((o) =>
        found(o, { art: "angebot", id: o.id, titel: offerTitle(state, o), datum: o.date, plan: false }),
      ),
    ...[...state.invoices.values()]
      .filter((i) => !i.archived && i.fileHash === hash)
      .map((i) => ({
        art: "rechnung" as const,
        id: i.id,
        titel: invoiceTitle(state, i),
        datum: i.date,
        plan: false,
        fruehereFassung: null,
      })),
  ].sort((a, b) => (b.datum ?? "").localeCompare(a.datum ?? ""));
}

function invoiceTitle(state: State, invoice: Invoice) {
  return ["Rechnung", state.contacts.get(invoice.contactId)?.name ?? "?", invoice.number]
    .filter(Boolean)
    .join(" ");
}

/** „Angebot Müller Bau für Rohbau“ */
export function offerTitle(state: State, offer: Offer): string {
  const contact = state.contacts.get(offer.contactId)?.name ?? "?";
  const position = state.positions.get(offer.positionId);
  return `Angebot ${contact}${position ? ` für ${position.name}` : ""}`;
}

export function threads(state: State): MailThread[] {
  const filed = [...state.documents.values()].flatMap((d) => {
    const mail = state.mails.get(d.fileHash);
    return mail && !d.archived ? [{ document: d, mail }] : [];
  });
  const keys = mailThreads(filed.map((f) => f.mail));
  const groups = new Map<string, typeof filed>();
  for (const item of filed) {
    const key = keys.get(item.mail.hash)!;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const time = (item: (typeof filed)[number]) => item.mail.sentAt ?? item.document.date;
  return [...groups.values()]
    .map((group) => {
      group.sort((a, b) => time(a).localeCompare(time(b)));
      const first = group[0]!;
      return {
        id: first.document.id,
        betreff: baseSubject(first.mail.subject) || first.document.title,
        datum: group.at(-1)!.document.date,
        mails: group.map(({ document, mail }) => ({
          dokumentId: document.id,
          titel: document.title,
          datum: document.date,
          hash: mail.hash,
          ...mailInfo(state, mail),
        })),
      };
    })
    .sort((a, b) => b.datum.localeCompare(a.datum));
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

const fileInfo = (state: State, hash: string): DocumentInfo["datei"] => {
  const file = state.files.get(hash);
  return {
    hash,
    name: file?.name ?? "?",
    mimeType: file?.mimeType ?? "application/octet-stream",
    groesse: file?.size ?? 0,
  };
};

const documentInfo = (state: State, document: Document): DocumentInfo => ({
  id: document.id,
  titel: document.title,
  datum: document.date,
  beschreibung: document.description,
  positionen: document.positionIds.flatMap((id) => {
    const position = state.positions.get(id);
    return position ? [{ id, pfad: positionPath(state, position) }] : [];
  }),
  datei: fileInfo(state, document.fileHash),
  plan: document.plan,
  fassungen: document.versions.map((v, index) => ({
    nummer: index + 1,
    datum: v.date,
    aenderung: v.note,
    datei: fileInfo(state, v.fileHash),
  })),
  mail: state.mails.has(document.fileHash) ? mailInfo(state, state.mails.get(document.fileHash)!) : null,
  chat: state.chats.has(document.fileHash)
    ? chatInfo(state, document, state.chats.get(document.fileHash)!)
    : null,
  archiviert: document.archived,
  version: state.streamVersions.get(`document-${document.id}`) ?? 0,
});

export function referenceTargets(state: State): ReferenceTarget[] {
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
      detail: d.plan ? `Plan, Fassung ${d.versions.length}` : `Dokument vom ${day(d.date)}`,
      archiviert: d.archived,
    })),
    ...[...state.invoices.values()].map((i) => ({
      art: "rechnung" as const,
      id: i.id,
      name: invoiceTitle(state, i),
      detail: [formatCents(i.amountCents), day(i.date)].filter(Boolean).join(", "),
      archiviert: i.archived,
    })),
    ...[...state.pages.values()].map((p) => ({
      art: "wiki" as const,
      id: p.id,
      name: p.title,
      detail: wikiPath(state, p)
        .map((a) => a.title)
        .join(" › "),
      archiviert: wikiHidden(state, p),
    })),
    ...[...allTasks(state)].map((t) => ({
      art: "aufgabe" as const,
      id: t.id,
      name: t.title,
      detail: t.doneDate ? `erledigt am ${day(t.doneDate)}` : t.dueDate ? `bis ${day(t.dueDate)}` : "Aufgabe",
      archiviert: t.archived,
    })),
    ...[...state.offers.values()].map((o) => {
      return {
        art: "angebot" as const,
        id: o.id,
        name: offerTitle(state, o),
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
    description:
      "Liefert ein Dokument mit den Stellen im Tagebuch, die darauf verweisen. Bei WhatsApp-Chats mit allen " +
      "Nachrichten.",
    historic: true,
    input: z.object({ dokument: z.string().describe("ID des Dokuments"), ...standFields }),
    run({ state }, input): DocumentDetail {
      const document = resolveDocument(state, input.dokument);
      const thread = threads(state).find((t) => t.mails.some((m) => m.dokumentId === document.id));
      return {
        ...documentInfo(state, document),
        nachrichten: state.chats.get(document.fileHash)?.messages.map(chatMessageInfo) ?? [],
        erwaehnungen: mentionsOf(state, "doc", document.id),
        wissen: pagesMentioning(state, "doc", document.id),
        verlauf: thread?.mails ?? [],
      };
    },
  }),
  defineQuery({
    name: "mails_lesen",
    title: "E-Mail-Verläufe auflisten",
    description:
      "Liefert die abgelegten E-Mails nach Verläufen geordnet. Den Text einer Mail liest datei_lesen mit " +
      "ihrem hash.",
    historic: true,
    input: z.object({ ...standFields }),
    run: ({ state }): MailThread[] => threads(state),
  }),
  defineQuery({
    name: "verweise_lesen",
    title: "Verweisziele auflisten",
    description:
      "Liefert alles, worauf ein Markdown-Text verweisen kann, als [Name](art:ID): Positionen (pos), " +
      "Dokumente (doc), Rechnungen (rechnung), Angebote (angebot), " +
      "Wissenseinträge (wiki) und Aufgaben (aufgabe).",
    historic: true,
    input: z.object({ ...standFields }),
    run: ({ state }): ReferenceTarget[] => referenceTargets(state),
  }),
];
