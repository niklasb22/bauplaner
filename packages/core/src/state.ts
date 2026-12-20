import {
  type DomainEvent,
  type EventData,
  type FieldType,
  type FieldValue,
  type InvoiceStatus,
  type Location,
  type PositionStatus,
  type StoredEvent,
  upcastEvent,
  type WeatherData,
} from "./events.ts";

import type { Loan } from "./loanModel.ts";
export interface DiaryEntry {
  date: string;
  text: string;
  /** Werte der benutzerdefinierten Felder nach Feld-ID. */
  fields: Record<string, FieldValue>;
  archived: boolean;
}

export interface Note {
  id: string;
  date: string;
  title: string;
  participantIds: string[];
  text: string;
  archived: boolean;
}

export interface FieldDefinition {
  id: string;
  label: string;
  fieldType: FieldType;
  options: string[];
  hidden: boolean;
}

export type Weather = WeatherData & { provisional: boolean; manual: boolean };

export interface Position {
  id: string;
  name: string;
  description: string;
  parentId: string | null;
  status: PositionStatus;
  /** Von Hand gepflegt, zählt nur ohne Unterpositionen. */
  progress: number;
  durationDays: number | null;
  contactId: string | null;
  selfPerformed: boolean;
  /** „Frühestens am“. */
  earliestStart: string | null;
  actualStart: string | null;
  actualEnd: string | null;
  /** Diese Position beginnt erst nach dem Ende dieser Vorgänger. */
  predecessors: { id: string; lagDays: number }[];
  /** Diese Position selbst wurde archiviert. Unterpositionen gelten dann mit als archiviert. */
  archived: boolean;
}

export interface Estimate {
  amountCents: number | null;
  reason: string;
  offerId: string | null;
  at: string;
}

export interface Offer {
  id: string;
  positionId: string;
  contactId: string;
  date: string;
  amountCents: number;
  fileHash: string;
  note: string;
  /** Älteste zuerst. Datum, Betrag und Datei des Angebots sind die der letzten. */
  versions: OfferVersion[];
  archived: boolean;
}

export interface OfferVersion {
  fileHash: string;
  date: string;
  amountCents: number;
  /** Was sich gegenüber der vorigen Fassung geändert hat. */
  note: string;
}

export interface Invoice {
  id: string;
  contactId: string;
  status: InvoiceStatus;
  amountCents: number;
  number: string;
  date: string | null;
  dueDate: string | null;
  paidDate: string | null;
  note: string;
  fileHash: string | null;
  shares: { positionId: string; amountCents: number }[];
  archived: boolean;
}

export interface Contact {
  id: string;
  name: string;
  contactPerson: string;
  phones: string[];
  emails: string[];
  note: string;
  /** Bauherr: Die Adresse wird E-Mails nicht zugeordnet, sie stünde sonst an fast jeder. */
  client: boolean;
  archived: boolean;
}

export interface WikiPage {
  id: string;
  title: string;
  text: string;
  parentId: string | null;
  /** Zeitpunkt der letzten Änderung am Inhalt. */
  changedAt: string;
  archived: boolean;
}

export interface Task {
  id: string;
  /** Zahlungsaufgaben werden beim Lesen aus der Rechnung abgeleitet. */
  invoiceId?: string;
  title: string;
  description: string;
  dueDate: string | null;
  doneDate: string | null;
  positionId: string | null;
  contactId: string | null;
  archived: boolean;
}

export type Mail = EventData<"MailParsed">;
export type Chat = EventData<"ChatParsed">;

export interface Document {
  id: string;
  title: string;
  date: string;
  description: string;
  positionIds: string[];
  /** Von Hand zugeordnete Kontakte (bei Chats). Leer: automatisch nach Name oder Nummer. */
  contactIds: string[];
  /** Datei der jüngsten Fassung. */
  fileHash: string;
  plan: boolean;
  /** In der gewählten Reihenfolge, die letzte ist die aktuelle. */
  versions: { fileHash: string; date: string; note: string }[];
  archived: boolean;
}

/** Schlüssel der obersten Ebene in `State.children`. */
export const ROOT = "";

export interface FileInfo {
  hash: string;
  name: string;
  mimeType: string;
  size: number;
}

/** Der Zustand wird ausschließlich aus Ereignissen berechnet. */
export interface State {
  lastSeq: number;
  streamVersions: Map<string, number>;
  project: { name: string; startDate: string | null; location: Location | null };
  files: Map<string, FileInfo>;
  /** Kopfdaten der E-Mails nach Prüfsumme der Datei. */
  mails: Map<string, Mail>;
  /** WhatsApp-Exporte nach Prüfsumme der Datei. */
  chats: Map<string, Chat>;
  positions: Map<string, Position>;
  /** Reihenfolge der Unterpositionen je Elternposition. */
  children: Map<string, string[]>;
  contacts: Map<string, Contact>;
  /** Tageseinträge nach Datum. */
  diary: Map<string, DiaryEntry>;
  notes: Map<string, Note>;
  fields: Map<string, FieldDefinition>;
  fieldOrder: string[];
  /** Wetter nach Datum. */
  weather: Map<string, Weather>;
  /** Verlauf der Schätzungen je Position, älteste zuerst. */
  estimates: Map<string, Estimate[]>;
  offers: Map<string, Offer>;
  invoices: Map<string, Invoice>;
  documents: Map<string, Document>;
  pages: Map<string, WikiPage>;
  /** Reihenfolge der Unterseiten je übergeordneter Seite. */
  pageChildren: Map<string, string[]>;
  tasks: Map<string, Task>;
  loans: Map<string, Loan>;
  /** Ab wann Rechnungen als auffällig hoch gelten (KO-05). */
  costWarning: { percent: number; minimumCents: number };
}

export const PROJECT_STREAM = "project";

export function initialState(): State {
  return {
    lastSeq: 0,
    streamVersions: new Map(),
    project: { name: "Mein Hausbau", startDate: null, location: null },
    files: new Map(),
    mails: new Map(),
    chats: new Map(),
    positions: new Map(),
    children: new Map(),
    contacts: new Map(),
    diary: new Map(),
    notes: new Map(),
    fields: new Map(),
    fieldOrder: [],
    weather: new Map(),
    estimates: new Map(),
    offers: new Map(),
    invoices: new Map(),
    documents: new Map(),
    pages: new Map(),
    pageChildren: new Map(),
    tasks: new Map(),
    loans: new Map(),
    costWarning: { percent: 20, minimumCents: 50_000 },
  };
}

function childList(children: Map<string, string[]>, parentId: string | null): string[] {
  const key = parentId ?? ROOT;
  let list = children.get(key);
  if (!list) {
    list = [];
    children.set(key, list);
  }
  return list;
}

/** Ersetzt eine Kontakt-ID in einer Liste, ohne dass er danach doppelt darin steht. */
const replaceId = (ids: string[], from: string, to: string): string[] =>
  ids.includes(from) ? [...new Set(ids.map((id) => (id === from ? to : id)))] : ids;

/** Lässt alle Verweise auf einen Kontakt auf einen anderen zeigen und entfernt ihn. */
function mergeContact(state: State, from: string, to: string): void {
  for (const position of state.positions.values()) {
    if (position.contactId === from) position.contactId = to;
  }
  for (const item of [...state.offers.values(), ...state.invoices.values(), ...state.tasks.values()]) {
    if (item.contactId === from) item.contactId = to;
  }
  for (const note of state.notes.values()) note.participantIds = replaceId(note.participantIds, from, to);
  for (const document of state.documents.values()) {
    document.contactIds = replaceId(document.contactIds, from, to);
  }
  for (const entry of state.diary.values()) {
    for (const [fieldId, value] of Object.entries(entry.fields)) {
      if (Array.isArray(value) && state.fields.get(fieldId)?.fieldType === "kontakte") {
        entry.fields[fieldId] = replaceId(value, from, to);
      }
    }
  }
  state.contacts.delete(from);
}

/** Ändert das Objekt nur, wenn es existiert. */
const pick = <T extends object, K extends keyof T>(from: T, keys: K[]) =>
  Object.fromEntries(keys.map((key) => [key, from[key]])) as Pick<T, K>;

/** Verschiebt einen Eintrag an eine andere Stelle. Ungültige Stellen ändern nichts. */
function move<T>(list: T[], from: number, to: number): void {
  if (from >= list.length || to >= list.length) return;
  list.splice(to, 0, ...list.splice(from, 1));
}

function patch<T extends object>(map: Map<string, T>, key: string, changes: Partial<T>): void {
  const current = map.get(key);
  if (current) Object.assign(current, changes);
}

export function applyEvent(state: State, event: DomainEvent): void {
  switch (event.type) {
    case "LoanOffered": {
      const { loanId, terms } = event.data;
      state.loans.set(loanId, {
        id: loanId,
        konditionen: terms,
        vertrag: false,
        archiviert: false,
        buchungen: [],
      });
      break;
    }
    case "LoanTermsChanged":
      patch(state.loans, event.data.loanId, { konditionen: event.data.terms });
      break;
    case "LoanSigned":
      patch(state.loans, event.data.loanId, { vertrag: true });
      break;
    case "LoanArchiveChanged":
      patch(state.loans, event.data.loanId, { archiviert: event.data.archived });
      break;
    case "LoanBooked":
      state.loans.get(event.data.loanId)!.buchungen.push(event.data.entry);
      break;
    case "LoanReversed": {
      const { loanId, entryId } = event.data;
      const loan = state.loans.get(loanId)!;
      loan.buchungen = loan.buchungen.filter((e) => e.id !== entryId);
      break;
    }
    case "ProjectSettingsChanged":
      if (event.data.name !== undefined) state.project.name = event.data.name;
      if (event.data.startDate !== undefined) state.project.startDate = event.data.startDate;
      if (event.data.location !== undefined) state.project.location = event.data.location;
      state.costWarning = {
        percent: event.data.costWarningPercent ?? state.costWarning.percent,
        minimumCents: event.data.costWarningMinimumCents ?? state.costWarning.minimumCents,
      };
      break;
    case "FileStored":
      state.files.set(event.data.hash, { ...event.data });
      break;
    case "MailParsed":
      state.mails.set(event.data.hash, { ...event.data });
      break;
    case "ChatParsed":
      state.chats.set(event.data.hash, { ...event.data });
      break;
    case "PositionCreated": {
      const { positionId, ...data } = event.data;
      state.positions.set(positionId, {
        id: positionId,
        name: data.name,
        parentId: data.parentId,
        description: data.description ?? "",
        status: data.status ?? "geplant",
        progress: 0,
        durationDays: data.durationDays ?? null,
        contactId: data.contactId ?? null,
        selfPerformed: data.selfPerformed ?? false,
        earliestStart: null,
        actualStart: null,
        actualEnd: null,
        predecessors: [],
        archived: false,
      });
      childList(state.children, data.parentId).push(positionId);
      break;
    }
    case "PositionChanged": {
      const { positionId, ...changes } = event.data;
      patch(state.positions, positionId, changes);
      break;
    }
    case "PositionDatesChanged": {
      const { positionId, ...changes } = event.data;
      patch(state.positions, positionId, changes);
      break;
    }
    case "DependencySet":
    case "DependencyRemoved": {
      const position = state.positions.get(event.data.positionId);
      if (!position) break;
      const { predecessorId } = event.data;
      const others = position.predecessors.filter((p) => p.id !== predecessorId);
      if (event.type === "DependencySet") {
        const link = { id: predecessorId, lagDays: event.data.lagDays };
        const at = position.predecessors.findIndex((p) => p.id === predecessorId);
        others.splice(at < 0 ? others.length : at, 0, link);
      }
      position.predecessors = others;
      break;
    }
    case "PositionMoved": {
      const { positionId, parentId, index } = event.data;
      const position = state.positions.get(positionId);
      if (!position) break;
      const from = childList(state.children, position.parentId);
      from.splice(from.indexOf(positionId), 1);
      childList(state.children, parentId).splice(index, 0, positionId);
      position.parentId = parentId;
      break;
    }
    case "PositionArchived":
    case "PositionRestored":
      patch(state.positions, event.data.positionId, { archived: event.type === "PositionArchived" });
      break;
    case "EstimateChanged": {
      const { positionId, amountCents, reason, offerId } = event.data;
      const entry = { amountCents, reason: reason ?? "", offerId: offerId ?? null, at: event.recordedAt };
      state.estimates.set(positionId, [...(state.estimates.get(positionId) ?? []), entry]);
      break;
    }
    case "OfferCreated": {
      const { offerId, ...data } = event.data;
      const first = { fileHash: data.fileHash, date: data.date, amountCents: data.amountCents, note: "" };
      state.offers.set(offerId, { id: offerId, archived: false, ...data, versions: [first] });
      break;
    }
    case "OfferChanged": {
      const { offerId, ...changes } = event.data;
      patch(state.offers, offerId, changes);
      // Datum, Betrag und Datei gehören zur aktuellen Fassung.
      const offer = state.offers.get(offerId);
      const current = offer?.versions.at(-1);
      if (offer && current) Object.assign(current, pick(offer, ["fileHash", "date", "amountCents"]));
      break;
    }
    case "OfferVersionAdded": {
      const { offerId, index, ...version } = event.data;
      const offer = state.offers.get(offerId);
      if (!offer) break;
      offer.versions.splice(index ?? offer.versions.length, 0, version);
      Object.assign(offer, pick(offer.versions.at(-1)!, ["fileHash", "date", "amountCents"]));
      break;
    }
    case "OfferVersionMoved": {
      const offer = state.offers.get(event.data.offerId);
      if (!offer) break;
      move(offer.versions, event.data.from, event.data.to);
      Object.assign(offer, pick(offer.versions.at(-1)!, ["fileHash", "date", "amountCents"]));
      break;
    }
    case "OfferArchived":
    case "OfferRestored":
      patch(state.offers, event.data.offerId, { archived: event.type === "OfferArchived" });
      break;
    case "InvoiceCreated": {
      const { invoiceId, ...data } = event.data;
      state.invoices.set(invoiceId, { id: invoiceId, archived: false, ...data });
      break;
    }
    case "InvoiceChanged": {
      const { invoiceId, ...changes } = event.data;
      patch(state.invoices, invoiceId, changes);
      break;
    }
    case "InvoiceArchived":
    case "InvoiceRestored":
      patch(state.invoices, event.data.invoiceId, { archived: event.type === "InvoiceArchived" });
      break;
    case "DocumentCreated": {
      const { documentId, ...data } = event.data;
      const first = { fileHash: data.fileHash, date: data.date, note: "" };
      state.documents.set(documentId, {
        id: documentId,
        archived: false,
        ...data,
        plan: data.plan ?? false,
        contactIds: data.contactIds ?? [],
        versions: [first],
      });
      break;
    }
    case "DocumentChanged": {
      const { documentId, ...changes } = event.data;
      patch(state.documents, documentId, changes);
      // Das Datum des Dokuments ist das der ersten Fassung, solange es keine weitere gibt.
      const document = state.documents.get(documentId);
      if (document?.versions.length === 1 && changes.date) document.versions[0]!.date = changes.date;
      break;
    }
    case "DocumentVersionAdded": {
      const { documentId, index, ...version } = event.data;
      const document = state.documents.get(documentId);
      if (!document) break;
      document.versions.splice(index ?? document.versions.length, 0, version);
      document.fileHash = document.versions.at(-1)!.fileHash;
      break;
    }
    case "DocumentVersionMoved": {
      const document = state.documents.get(event.data.documentId);
      if (!document) break;
      move(document.versions, event.data.from, event.data.to);
      document.fileHash = document.versions.at(-1)!.fileHash;
      break;
    }
    case "DocumentArchived":
    case "DocumentRestored":
      patch(state.documents, event.data.documentId, { archived: event.type === "DocumentArchived" });
      break;
    case "WikiPageCreated": {
      const { pageId, title, parentId, text } = event.data;
      const page = { id: pageId, title, parentId, text, changedAt: event.recordedAt, archived: false };
      state.pages.set(pageId, page);
      childList(state.pageChildren, parentId).push(pageId);
      break;
    }
    case "WikiPageChanged": {
      const { pageId, ...changes } = event.data;
      patch(state.pages, pageId, { ...changes, changedAt: event.recordedAt });
      break;
    }
    case "WikiPageMoved": {
      const { pageId, parentId, index } = event.data;
      const page = state.pages.get(pageId);
      if (!page) break;
      const from = childList(state.pageChildren, page.parentId);
      from.splice(from.indexOf(pageId), 1);
      childList(state.pageChildren, parentId).splice(index, 0, pageId);
      page.parentId = parentId;
      break;
    }
    case "WikiPageArchived":
    case "WikiPageRestored":
      patch(state.pages, event.data.pageId, { archived: event.type === "WikiPageArchived" });
      break;
    case "TaskCreated": {
      const { taskId, ...data } = event.data;
      state.tasks.set(taskId, {
        id: taskId,
        doneDate: null,
        archived: false,
        ...data,
        positionId: data.positionId ?? null,
        contactId: data.contactId ?? null,
      });
      break;
    }
    case "TaskChanged": {
      const { taskId, ...changes } = event.data;
      patch(state.tasks, taskId, changes);
      break;
    }
    case "TaskCompleted":
      patch(state.tasks, event.data.taskId, { doneDate: event.data.date });
      break;
    case "TaskReopened":
      patch(state.tasks, event.data.taskId, { doneDate: null });
      break;
    case "TaskArchived":
    case "TaskRestored":
      patch(state.tasks, event.data.taskId, { archived: event.type === "TaskArchived" });
      break;
    case "ContactCreated": {
      const { contactId, ...data } = event.data;
      state.contacts.set(contactId, { id: contactId, archived: false, client: false, ...data });
      break;
    }
    case "ContactChanged": {
      const { contactId, ...changes } = event.data;
      patch(state.contacts, contactId, changes);
      break;
    }
    case "ContactArchived":
    case "ContactRestored":
      patch(state.contacts, event.data.contactId, { archived: event.type === "ContactArchived" });
      break;
    case "ContactMerged":
      mergeContact(state, event.data.contactId, event.data.intoId);
      break;
    case "DiaryEntryCreated": {
      const { date, text, fields } = event.data;
      state.diary.set(date, { date, text, fields: { ...fields }, archived: false });
      break;
    }
    case "DiaryEntryChanged": {
      const entry = state.diary.get(event.data.date);
      if (!entry) break;
      if (event.data.text !== undefined) entry.text = event.data.text;
      for (const [fieldId, value] of Object.entries(event.data.fields ?? {})) {
        if (value === null) delete entry.fields[fieldId];
        else entry.fields[fieldId] = value;
      }
      break;
    }
    case "DiaryEntryArchived":
    case "DiaryEntryRestored":
      patch(state.diary, event.data.date, { archived: event.type === "DiaryEntryArchived" });
      break;
    case "NoteCreated": {
      const { noteId, ...data } = event.data;
      state.notes.set(noteId, { id: noteId, archived: false, ...data });
      break;
    }
    case "NoteChanged": {
      const { noteId, ...changes } = event.data;
      patch(state.notes, noteId, changes);
      break;
    }
    case "NoteArchived":
    case "NoteRestored":
      patch(state.notes, event.data.noteId, { archived: event.type === "NoteArchived" });
      break;
    case "FieldDefined": {
      const { fieldId, ...data } = event.data;
      state.fields.set(fieldId, { id: fieldId, hidden: false, ...data });
      state.fieldOrder.push(fieldId);
      break;
    }
    case "FieldChanged": {
      const { fieldId, ...changes } = event.data;
      patch(state.fields, fieldId, changes);
      break;
    }
    case "FieldMoved": {
      const { fieldId, index } = event.data;
      state.fieldOrder.splice(state.fieldOrder.indexOf(fieldId), 1);
      state.fieldOrder.splice(index, 0, fieldId);
      break;
    }
    case "WeatherRecorded": {
      const { date, ...weather } = event.data;
      state.weather.set(date, weather);
      break;
    }
  }
  state.streamVersions.set(event.streamId, event.streamVersion);
  state.lastSeq = event.seq;
}

export function replay(events: Iterable<StoredEvent>): State {
  const state = initialState();
  for (const event of events) applyEvent(state, upcastEvent(event));
  return state;
}
