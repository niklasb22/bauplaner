import { z } from "zod";
import { chatContacts, chatDays, chatDocuments, chatPreview } from "./chat.ts";
import { loanQueries } from "./commands/loans.ts";
import { contactRef, positionRef } from "./commands/shared.ts";
import { costQueries, type InvoiceInfo, invoiceInfo, type OfferInfo, offerInfo } from "./costQueries.ts";
import { type Area, describeEvent, eventAreas } from "./describe.ts";
import { type DiaryHit, mentionsOf, type NoteInfo, noteInfo } from "./diary.ts";
import { diaryQueries } from "./diaryQueries.ts";
import { documentQueries } from "./documentQueries.ts";
import { type Location, type PositionStatus, upcastEvent } from "./events.ts";
import { graphQueries } from "./graph.ts";
import { isContactOf } from "./mail.ts";
import { toEuro } from "./money.ts";
import { defineQuery, type Query, type QueryContext } from "./registry.ts";
import { type Plan, schedule } from "./schedule.ts";
import { type Dependency, predecessorsOf, scheduleQueries, successorsOf } from "./scheduleQueries.ts";
import { standFields } from "./stand.ts";
import {
  applyEvent,
  type Contact,
  initialState,
  type Position,
  PROJECT_STREAM,
  type State,
} from "./state.ts";
import { sortedTasks, type TaskInfo, taskQueries } from "./tasks.ts";
import {
  childrenOf,
  isHidden,
  positionPath,
  resolveContact,
  resolvePosition,
  rollup,
  subtreeIds,
} from "./tree.ts";
import { warningQueries } from "./warnings.ts";
import { pagesMentioning, type WikiLink, wikiQueries } from "./wiki.ts";

export interface ProjectOverview {
  name: string;
  projektstart: string | null;
  version: number;
  anzahlDateien: number;
  ort: Location | null;
  kostenwarnung: { prozent: number; mindestbetrag: number };
  standSeq: number;
}

export interface TimelineEntry {
  seq: number;
  zeitpunkt: string;
  quelle: string;
  bereich: Area;
  text: string;
}

export interface PositionNode {
  id: string;
  name: string;
  pfad: string;
  uebergeordnetId: string | null;
  status: PositionStatus;
  fortschritt: number;
  dauerTage: number | null;
  /** Fortschritt und Dauer stammen aus den Unterpositionen. */
  berechnet: boolean;
  kontakt: { id: string; name: string } | null;
  eigenleistung: boolean;
  /** Selbst oder über eine übergeordnete Position archiviert. */
  archiviert: boolean;
  version: number;
  kinder: PositionNode[];
}

export interface PositionDetail extends PositionNode {
  beschreibung: string;
  verlauf: TimelineEntry[];
  erwaehnungen: DiaryHit[];
  wissen: WikiLink[];
  /** Berechnete Termine, null ohne Projektstart. */
  termin: Plan | null;
  fruehestens: string | null;
  istStart: string | null;
  istEnde: string | null;
  vorgaenger: Dependency[];
  nachfolger: Dependency[];
  aufgaben: TaskInfo[];
}

export interface ContactInfo {
  id: string;
  name: string;
  ansprechpartner: string;
  telefon: string[];
  email: string[];
  notiz: string;
  bauherr: boolean;
  archiviert: boolean;
  version: number;
}

export interface ContactDetail extends ContactInfo {
  positionen: { id: string; pfad: string }[];
  notizen: NoteInfo[];
  angebote: OfferInfo[];
  rechnungen: InvoiceInfo[];
  /** Summe der Rechnungen in Euro. */
  rechnungssumme: number;
  aufgaben: TaskInfo[];
  /** E-Mails, WhatsApp-Nachrichten je Tag und Gesprächsnotizen, neueste zuerst. */
  verlauf: ContactEvent[];
}

export interface ContactEvent {
  art: "mail" | "chat" | "notiz";
  /** Bei E-Mails und Chats die ID des Dokuments. */
  id: string;
  datum: string;
  titel: string;
  detail: string;
}

/** E-Mails mit einer Adresse des Kontakts und Notizen, an denen er teilnahm. */
function contactEvents(state: State, contact: Contact): ContactEvent[] {
  const mails = [...state.documents.values()].flatMap((document) => {
    const mail = state.mails.get(document.fileHash);
    if (!mail || document.archived || !isContactOf(contact, mail)) return [];
    const event: ContactEvent = {
      art: "mail",
      id: document.id,
      datum: document.date,
      titel: document.title,
      detail: `von ${mail.from}`,
    };
    return [{ event, time: mail.sentAt ?? document.date }];
  });
  // Ein Eintrag je Tag, an dem im Chat geschrieben wurde.
  const chats = chatDocuments(state)
    .filter(({ document, chat }) => chatContacts(state, document, chat).some((c) => c.id === contact.id))
    .flatMap(({ document, chat }) =>
      [...chatDays(chat)].flatMap(([datum, messages]) => {
        if (!messages.some((m) => m.from)) return [];
        const event: ContactEvent = {
          art: "chat",
          id: document.id,
          datum,
          titel: document.title,
          detail: chatPreview(messages),
        };
        return [{ event, time: `${datum}T${messages.at(-1)!.time}` }];
      }),
    );
  const notes = [...state.notes.values()]
    .filter((n) => !n.archived && n.participantIds.includes(contact.id))
    .map((n) => {
      const event: ContactEvent = {
        art: "notiz",
        id: n.id,
        datum: n.date,
        titel: n.title,
        detail: n.text.replace(/\s+/g, " ").trim().slice(0, 140),
      };
      return { event, time: n.date };
    });
  return [...mails, ...chats, ...notes]
    .sort((a, b) => b.event.datum.localeCompare(a.event.datum) || b.time.localeCompare(a.time))
    .map((entry) => entry.event);
}

function toNode(state: State, position: Position, includeArchived: boolean): PositionNode {
  const { progress, weight, computed } = rollup(state, position);
  const contact = position.contactId ? state.contacts.get(position.contactId) : undefined;
  return {
    id: position.id,
    name: position.name,
    pfad: positionPath(state, position),
    uebergeordnetId: position.parentId,
    status: position.status,
    fortschritt: Math.round(progress),
    dauerTage: computed ? weight : position.durationDays,
    berechnet: computed,
    kontakt: contact ? { id: contact.id, name: contact.name } : null,
    eigenleistung: position.selfPerformed,
    archiviert: isHidden(state, position),
    version: state.streamVersions.get(`position-${position.id}`) ?? 0,
    kinder: childrenOf(state, position.id)
      .filter((child) => includeArchived || !child.archived)
      .map((child) => toNode(state, child, includeArchived)),
  };
}

const toContact = (state: State, contact: Contact): ContactInfo => ({
  id: contact.id,
  name: contact.name,
  ansprechpartner: contact.contactPerson,
  telefon: contact.phones,
  email: contact.emails,
  notiz: contact.note,
  bauherr: contact.client,
  archiviert: contact.archived,
  version: state.streamVersions.get(`contact-${contact.id}`) ?? 0,
});

interface TimelineFilter {
  limit: number;
  vorSeq?: number;
  quelle?: string;
  bereich?: Area;
  streams?: Set<string>;
}

/** Die neuesten passenden Einträge, neueste zuerst. */
function timeline(events: QueryContext["events"], filter: TimelineFilter): TimelineEntry[] {
  const state = initialState();
  const entries: TimelineEntry[] = [];
  for (const stored of events()) {
    const event = upcastEvent(stored);
    const bereich = eventAreas[event.type];
    const matches =
      (filter.vorSeq === undefined || event.seq < filter.vorSeq) &&
      (filter.quelle === undefined || event.meta.source === filter.quelle) &&
      (filter.bereich === undefined || bereich === filter.bereich) &&
      (filter.streams === undefined || filter.streams.has(event.streamId));
    if (matches) {
      entries.push({
        seq: event.seq,
        zeitpunkt: event.recordedAt,
        quelle: event.meta.source,
        bereich,
        text: describeEvent(state, event),
      });
      if (entries.length > filter.limit) entries.shift();
    }
    applyEvent(state, event);
  }
  return entries.reverse();
}

const positionStreams = (state: State, id: string) =>
  new Set(
    subtreeIds(state, id).flatMap((child) => [`position-${child}`, `schedule-${child}`, `cost-${child}`]),
  );

export const queries: Query[] = [
  ...loanQueries,
  ...diaryQueries,
  ...costQueries,
  ...scheduleQueries,
  ...documentQueries,
  ...graphQueries,
  ...wikiQueries,
  ...warningQueries,
  ...taskQueries,
  defineQuery({
    name: "projekt_uebersicht",
    title: "Projektübersicht",
    description: "Liefert Projektname, Projektstart, aktuelle Version und Anzahl gespeicherter Dateien.",
    historic: true,
    input: z.object({ ...standFields }),
    run({ state }): ProjectOverview {
      return {
        name: state.project.name,
        projektstart: state.project.startDate,
        version: state.streamVersions.get(PROJECT_STREAM) ?? 0,
        anzahlDateien: state.files.size,
        ort: state.project.location,
        kostenwarnung: {
          prozent: state.costWarning.percent,
          mindestbetrag: toEuro(state.costWarning.minimumCents),
        },
        standSeq: state.lastSeq,
      };
    },
  }),
  defineQuery({
    name: "positionen_lesen",
    title: "Baustruktur lesen",
    description:
      "Liefert alle Positionen als Baum mit Status, Fortschritt, Dauer und Kontakt. " +
      "Mit standSeq oder standDatum auch für frühere Datenstände.",
    historic: true,
    input: z.object({ mitArchivierten: z.boolean().default(false), ...standFields }),
    run({ state }, input): PositionNode[] {
      return childrenOf(state, null)
        .filter((p) => input.mitArchivierten || !p.archived)
        .map((p) => toNode(state, p, input.mitArchivierten));
    },
  }),
  defineQuery({
    name: "position_lesen",
    title: "Position lesen",
    description: "Liefert eine Position mit Beschreibung, Unterpositionen, Aufgaben und Änderungsverlauf.",
    historic: true,
    input: z.object({ position: positionRef, ...standFields }),
    run({ state, events }, input): PositionDetail {
      const position = resolvePosition(state, input.position, { includeHidden: true });
      return {
        ...toNode(state, position, false),
        beschreibung: position.description,
        erwaehnungen: mentionsOf(state, "pos", position.id),
        wissen: pagesMentioning(state, "pos", position.id),
        termin: schedule(state).get(position.id) ?? null,
        fruehestens: position.earliestStart,
        istStart: position.actualStart,
        istEnde: position.actualEnd,
        vorgaenger: predecessorsOf(state, position),
        nachfolger: successorsOf(state, position.id),
        aufgaben: sortedTasks(state, (t) => !t.archived && t.positionId === position.id),
        verlauf: timeline(events, { limit: 50, streams: positionStreams(state, position.id) }),
      };
    },
  }),
  defineQuery({
    name: "kontakte_lesen",
    title: "Kontakte lesen",
    description: "Liefert alle Kontakte, alphabetisch.",
    historic: true,
    input: z.object({ mitArchivierten: z.boolean().default(false), ...standFields }),
    run({ state }, input): ContactInfo[] {
      return [...state.contacts.values()]
        .filter((c) => input.mitArchivierten || !c.archived)
        .sort((a, b) => a.name.localeCompare(b.name, "de"))
        .map((c) => toContact(state, c));
    },
  }),
  defineQuery({
    name: "kontakt_lesen",
    title: "Kontakt lesen",
    description:
      "Liefert einen Kontakt mit seinen Positionen, Aufgaben, Angeboten und Rechnungen sowie dem Verlauf aus " +
      "WhatsApp-Nachrichten (je Tag), " +
      "E-Mails und Gesprächsnotizen.",
    historic: true,
    input: z.object({ kontakt: contactRef, ...standFields }),
    run({ state }, input): ContactDetail {
      const contact = resolveContact(state, input.kontakt, { includeArchived: true });
      const invoices = [...state.invoices.values()].filter((i) => !i.archived && i.contactId === contact.id);
      return {
        verlauf: contactEvents(state, contact),
        angebote: [...state.offers.values()]
          .filter((o) => !o.archived && o.contactId === contact.id)
          .map((o) => offerInfo(state, o)),
        rechnungen: invoices.map((i) => invoiceInfo(state, i)),
        rechnungssumme: toEuro(invoices.reduce((sum, i) => sum + i.amountCents, 0)),
        aufgaben: sortedTasks(state, (t) => !t.archived && t.contactId === contact.id),
        ...toContact(state, contact),
        positionen: [...state.positions.values()]
          .filter((p) => p.contactId === contact.id && !isHidden(state, p))
          .map((p) => ({ id: p.id, pfad: positionPath(state, p) })),
        notizen: [...state.notes.values()]
          .filter((n) => !n.archived && n.participantIds.includes(contact.id))
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((n) => noteInfo(state, n)),
      };
    },
  }),
  defineQuery({
    name: "zeitachse_lesen",
    title: "Zeitachse lesen",
    description:
      "Liefert die letzten Änderungen als lesbare Sätze, neueste zuerst. " +
      "Die Nummer seq kann bei anderen Abfragen als standSeq verwendet werden.",
    input: z.object({
      limit: z.number().int().min(1).max(500).default(50),
      vorSeq: z.number().int().positive().optional().describe("Nur Einträge vor dieser Nummer (Blättern)"),
      quelle: z.enum(["ui", "mcp", "system"]).optional().describe("Nur Änderungen aus dieser Quelle"),
      bereich: z
        .enum([
          "projekt",
          "positionen",
          "termine",
          "kosten",
          "kontakte",
          "tagebuch",
          "dateien",
          "wissen",
          "aufgaben",
        ])
        .optional(),
      position: positionRef.optional().describe("Nur diese Position samt Unterpositionen"),
    }),
    run({ state, events }, input): TimelineEntry[] {
      const streams = input.position
        ? positionStreams(state, resolvePosition(state, input.position, { includeHidden: true }).id)
        : undefined;
      return timeline(events, { ...input, streams });
    },
  }),
];
