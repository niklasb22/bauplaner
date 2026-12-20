import type { DomainEvent, EventData, EventType, PositionStatus } from "./events.ts";
import { loanKinds } from "./loanModel.ts";
import { formatCents } from "./money.ts";
import type { State } from "./state.ts";

export type Area =
  | "projekt"
  | "positionen"
  | "termine"
  | "kosten"
  | "kontakte"
  | "tagebuch"
  | "dateien"
  | "wissen"
  | "aufgaben";

export const eventAreas: Record<EventType, Area> = {
  LoanOffered: "kosten",
  LoanTermsChanged: "kosten",
  LoanSigned: "kosten",
  LoanArchiveChanged: "kosten",
  LoanBooked: "kosten",
  LoanReversed: "kosten",
  ProjectSettingsChanged: "projekt",
  FileStored: "dateien",
  MailParsed: "dateien",
  ChatParsed: "dateien",
  PositionCreated: "positionen",
  PositionChanged: "positionen",
  PositionMoved: "positionen",
  PositionArchived: "positionen",
  PositionRestored: "positionen",
  PositionDatesChanged: "termine",
  DependencySet: "termine",
  DependencyRemoved: "termine",
  EstimateChanged: "kosten",
  OfferCreated: "kosten",
  OfferChanged: "kosten",
  OfferArchived: "kosten",
  OfferRestored: "kosten",
  OfferVersionAdded: "kosten",
  OfferVersionMoved: "kosten",
  InvoiceCreated: "kosten",
  InvoiceChanged: "kosten",
  InvoiceArchived: "kosten",
  InvoiceRestored: "kosten",
  DocumentCreated: "dateien",
  DocumentChanged: "dateien",
  DocumentVersionAdded: "dateien",
  DocumentVersionMoved: "dateien",
  DocumentArchived: "dateien",
  DocumentRestored: "dateien",
  WikiPageCreated: "wissen",
  WikiPageChanged: "wissen",
  WikiPageMoved: "wissen",
  WikiPageArchived: "wissen",
  WikiPageRestored: "wissen",
  TaskCreated: "aufgaben",
  TaskChanged: "aufgaben",
  TaskCompleted: "aufgaben",
  TaskReopened: "aufgaben",
  TaskArchived: "aufgaben",
  TaskRestored: "aufgaben",
  ContactCreated: "kontakte",
  ContactChanged: "kontakte",
  ContactArchived: "kontakte",
  ContactRestored: "kontakte",
  ContactMerged: "kontakte",
  DiaryEntryCreated: "tagebuch",
  DiaryEntryChanged: "tagebuch",
  DiaryEntryArchived: "tagebuch",
  DiaryEntryRestored: "tagebuch",
  NoteCreated: "tagebuch",
  NoteChanged: "tagebuch",
  NoteArchived: "tagebuch",
  NoteRestored: "tagebuch",
  FieldDefined: "tagebuch",
  FieldChanged: "tagebuch",
  FieldMoved: "tagebuch",
  WeatherRecorded: "tagebuch",
};

export const statusLabels: Record<PositionStatus, string> = {
  geplant: "geplant",
  beauftragt: "beauftragt",
  in_arbeit: "in Arbeit",
  abgeschlossen: "abgeschlossen",
};

const datum = (iso: string | null) => (iso ? iso.split("-").reverse().join(".") : "nicht gesetzt");
const days = (value: number | null) => (value === null ? "ohne" : `${value} Tage`);
const positionName = (state: State, id: string) => state.positions.get(id)?.name ?? "?";
const parentName = (state: State, id: string | null) =>
  id ? `„${positionName(state, id)}“` : "oberste Ebene";
const contactName = (state: State, id: string | null) =>
  id ? `„${state.contacts.get(id)?.name ?? "?"}“` : "keiner";

const documentTitle = (state: State, id: string) => `„${state.documents.get(id)?.title ?? "?"}“`;
const taskTitle = (state: State, id: string) => `„${state.tasks.get(id)?.title ?? "?"}“`;
const pageTitle = (state: State, id: string) => `„${state.pages.get(id)?.title ?? "?"}“`;
const noteTitle = (state: State, id: string) => `„${state.notes.get(id)?.title ?? "?"}“`;

function describeChange(before: State, data: EventData<"PositionChanged">): string {
  const old = before.positions.get(data.positionId);
  if (!old) return "Position geändert";
  const parts: string[] = [];
  if (data.name !== undefined) parts.push(`umbenannt in „${data.name}“`);
  if (data.status !== undefined) {
    parts.push(`Status von „${statusLabels[old.status]}“ auf „${statusLabels[data.status]}“ geändert`);
  }
  if (data.progress !== undefined) {
    parts.push(`Fortschritt von ${old.progress} % auf ${data.progress} % geändert`);
  }
  if (data.durationDays !== undefined) {
    parts.push(`Dauer von ${days(old.durationDays)} auf ${days(data.durationDays)} geändert`);
  }
  if (data.description !== undefined) parts.push("Beschreibung geändert");
  if (data.contactId !== undefined && data.contactId !== old.contactId) {
    parts.push(
      `Kontakt von ${contactName(before, old.contactId)} auf ${contactName(before, data.contactId)} geändert`,
    );
  }
  if (data.selfPerformed !== undefined && data.selfPerformed !== old.selfPerformed) {
    parts.push(data.selfPerformed ? "als Eigenleistung markiert" : "Eigenleistung entfernt");
  }
  return `Position „${old.name}“: ${parts.join(", ")}`;
}

const contactLabels = {
  name: "Name",
  contactPerson: "Ansprechpartner",
  phones: "Telefon",
  emails: "E-Mail",
  note: "Notiz",
  client: "Bauherr",
} as const;

/** Deutscher Satz für die Zeitachse. `before` ist der Zustand vor dem Ereignis. */
export function describeEvent(before: State, event: DomainEvent): string {
  switch (event.type) {
    case "LoanOffered":
      return `Kreditangebot von ${event.data.terms.bank} erfasst`;
    case "LoanTermsChanged":
      return `Kreditkonditionen bei ${event.data.terms.bank} geändert`;
    case "LoanSigned":
      return `Kredit bei ${before.loans.get(event.data.loanId)?.konditionen.bank} abgeschlossen`;
    case "LoanArchiveChanged":
      return `Kredit bei ${before.loans.get(event.data.loanId)?.konditionen.bank} ${event.data.archived ? "archiviert" : "wiederhergestellt"}`;
    case "LoanBooked": {
      const { entry, loanId } = event.data;
      return `${before.loans.get(loanId)?.konditionen.bank} · ${loanKinds[entry.art]} über ${formatCents(Math.round(entry.betrag * 100))} ${entry.geplant ? "geplant" : "gebucht"}`;
    }
    case "LoanReversed":
      return `Krediteintrag bei ${before.loans.get(event.data.loanId)?.konditionen.bank} zurückgenommen`;
    case "ProjectSettingsChanged": {
      const parts: string[] = [];
      const { name, startDate } = event.data;
      if (name !== undefined) parts.push(`Projektname von „${before.project.name}“ auf „${name}“ geändert`);
      if (startDate !== undefined) {
        parts.push(`Projektstart von ${datum(before.project.startDate)} auf ${datum(startDate)} geändert`);
      }
      const { location } = event.data;
      if (location !== undefined) {
        const from = before.project.location ? `„${before.project.location.name}“` : "nicht gesetzt";
        const to = location ? `„${location.name}“` : "nicht gesetzt";
        parts.push(`Baustellenort von ${from} auf ${to} geändert`);
      }
      if (event.data.costWarningPercent !== undefined || event.data.costWarningMinimumCents !== undefined) {
        parts.push("Schwellen der Kostenwarnung geändert");
      }
      return parts.join(", ");
    }
    case "FileStored":
      return `Datei „${event.data.name}“ gespeichert`;
    case "PositionCreated": {
      const { name, parentId } = event.data;
      const where = parentId ? ` unter ${parentName(before, parentId)}` : "";
      return `Position „${name}“${where} angelegt`;
    }
    case "PositionChanged":
      return describeChange(before, event.data);
    case "PositionMoved": {
      const old = before.positions.get(event.data.positionId);
      const name = positionName(before, event.data.positionId);
      if (old?.parentId === event.data.parentId) return `Position „${name}“ umsortiert`;
      const from = parentName(before, old?.parentId ?? null);
      return `Position „${name}“ von ${from} nach ${parentName(before, event.data.parentId)} verschoben`;
    }
    case "PositionArchived":
      return `Position „${positionName(before, event.data.positionId)}“ archiviert`;
    case "PositionRestored":
      return `Position „${positionName(before, event.data.positionId)}“ wiederhergestellt`;
    case "PositionDatesChanged": {
      const old = before.positions.get(event.data.positionId);
      const parts: string[] = [];
      const change = (label: string, from: string | null | undefined, to: string | null | undefined) => {
        if (to !== undefined) parts.push(`${label} von ${datum(from ?? null)} auf ${datum(to)} geändert`);
      };
      change("„frühestens am“", old?.earliestStart, event.data.earliestStart);
      change("Ist-Start", old?.actualStart, event.data.actualStart);
      change("Ist-Ende", old?.actualEnd, event.data.actualEnd);
      return `Position „${old?.name ?? "?"}“: ${parts.join(", ")}`;
    }
    case "DependencySet": {
      const { positionId, predecessorId, lagDays } = event.data;
      const wait = lagDays ? ` (${lagDays} Tage Wartezeit)` : "";
      return `„${positionName(before, positionId)}“ beginnt nach „${positionName(before, predecessorId)}“${wait}`;
    }
    case "DependencyRemoved": {
      const { positionId, predecessorId } = event.data;
      return `Abhängigkeit von „${positionName(before, positionId)}“ zu „${positionName(before, predecessorId)}“ entfernt`;
    }
    case "EstimateChanged": {
      const { positionId, amountCents, reason } = event.data;
      const old = before.estimates.get(positionId)?.at(-1)?.amountCents ?? null;
      const money = (value: number | null) => (value === null ? "keine" : formatCents(value));
      const why = reason ? ` (${reason})` : "";
      return `Kostenschätzung „${positionName(before, positionId)}“ von ${money(old)} auf ${money(amountCents)} geändert${why}`;
    }
    case "OfferCreated": {
      const { contactId, amountCents, positionId } = event.data;
      return `Angebot von ${contactName(before, contactId)} über ${formatCents(amountCents)} zu „${positionName(before, positionId)}“ erfasst`;
    }
    case "OfferChanged":
    case "OfferArchived":
    case "OfferRestored": {
      const offer = before.offers.get(event.data.offerId);
      const action = {
        OfferChanged: "geändert",
        OfferArchived: "archiviert",
        OfferRestored: "wiederhergestellt",
      };
      return `Angebot von ${contactName(before, offer?.contactId ?? null)} ${action[event.type]}`;
    }
    case "OfferVersionAdded": {
      const offer = before.offers.get(event.data.offerId);
      return `Neue Fassung vom Angebot von ${contactName(before, offer?.contactId ?? null)} über ${formatCents(event.data.amountCents)}: ${event.data.note}`;
    }
    case "OfferVersionMoved": {
      const offer = before.offers.get(event.data.offerId);
      return `Fassung ${event.data.from + 1} vom Angebot von ${contactName(before, offer?.contactId ?? null)} an Stelle ${event.data.to + 1} verschoben`;
    }
    case "InvoiceCreated": {
      const { contactId, amountCents, status } = event.data;
      return `Rechnung von ${contactName(before, contactId)} über ${formatCents(amountCents)} erfasst (${status})`;
    }
    case "InvoiceChanged": {
      const old = before.invoices.get(event.data.invoiceId);
      const name = `Rechnung von ${contactName(before, old?.contactId ?? null)} über ${formatCents(old?.amountCents ?? 0)}`;
      const parts: string[] = [];
      const { status, amountCents, shares, fileHash } = event.data;
      if (status !== undefined) parts.push(`Status von „${old?.status}“ auf „${status}“`);
      if (amountCents !== undefined) parts.push(`Betrag auf ${formatCents(amountCents)}`);
      if (shares !== undefined) parts.push("Aufteilung");
      if (fileHash !== undefined) parts.push("PDF");
      return `${name} geändert${parts.length ? `: ${parts.join(", ")}` : ""}`;
    }
    case "InvoiceArchived":
    case "InvoiceRestored": {
      const invoice = before.invoices.get(event.data.invoiceId);
      const action = event.type === "InvoiceArchived" ? "archiviert" : "wiederhergestellt";
      return `Rechnung von ${contactName(before, invoice?.contactId ?? null)} über ${formatCents(invoice?.amountCents ?? 0)} ${action}`;
    }
    case "ChatParsed":
      return `WhatsApp-Chat „${event.data.title}“ eingelesen (${event.data.messages.length} Nachrichten)`;
    case "MailParsed":
      return `E-Mail „${event.data.subject || "ohne Betreff"}“ von ${event.data.from} eingelesen`;
    case "DocumentCreated":
      return `${event.data.plan ? "Plan" : "Dokument"} „${event.data.title}“ abgelegt`;
    case "DocumentChanged": {
      const labels = {
        title: "Titel",
        date: "Datum",
        description: "Beschreibung",
        positionIds: "Zuordnung",
        plan: "Art",
        contactIds: "Kontakte",
      };
      const fields = Object.entries(labels)
        .filter(([key]) => event.data[key as keyof typeof labels] !== undefined)
        .map(([, label]) => label);
      return `Dokument ${documentTitle(before, event.data.documentId)}: ${fields.join(", ")} geändert`;
    }
    case "DocumentVersionAdded":
      return `Neue Fassung von ${documentTitle(before, event.data.documentId)}: ${event.data.note}`;
    case "DocumentVersionMoved":
      return `Fassung ${event.data.from + 1} von ${documentTitle(before, event.data.documentId)} an Stelle ${event.data.to + 1} verschoben`;
    case "DocumentArchived":
      return `Dokument ${documentTitle(before, event.data.documentId)} archiviert`;
    case "DocumentRestored":
      return `Dokument ${documentTitle(before, event.data.documentId)} wiederhergestellt`;
    case "WikiPageCreated":
      return `Wissenseintrag „${event.data.title}“ angelegt`;
    case "WikiPageChanged": {
      const parts = [event.data.title !== undefined && "Titel", event.data.text !== undefined && "Text"];
      return `Wissenseintrag ${pageTitle(before, event.data.pageId)}: ${parts.filter(Boolean).join(", ")} geändert`;
    }
    case "WikiPageMoved":
      return `Wissenseintrag ${pageTitle(before, event.data.pageId)} verschoben`;
    case "WikiPageArchived":
      return `Wissenseintrag ${pageTitle(before, event.data.pageId)} archiviert`;
    case "WikiPageRestored":
      return `Wissenseintrag ${pageTitle(before, event.data.pageId)} wiederhergestellt`;
    case "TaskCreated":
      return `Aufgabe „${event.data.title}“ angelegt`;
    case "TaskChanged": {
      const parts = [
        event.data.title !== undefined && "Titel",
        event.data.description !== undefined && "Beschreibung",
        event.data.dueDate !== undefined && "Zieltermin",
        event.data.positionId !== undefined && "Position",
        event.data.contactId !== undefined && "Kontakt",
      ];
      return `Aufgabe ${taskTitle(before, event.data.taskId)}: ${parts.filter(Boolean).join(", ")} geändert`;
    }
    case "TaskCompleted":
      return `Aufgabe ${taskTitle(before, event.data.taskId)} erledigt`;
    case "TaskReopened":
      return `Aufgabe ${taskTitle(before, event.data.taskId)} wieder geöffnet`;
    case "TaskArchived":
      return `Aufgabe ${taskTitle(before, event.data.taskId)} archiviert`;
    case "TaskRestored":
      return `Aufgabe ${taskTitle(before, event.data.taskId)} wiederhergestellt`;
    case "ContactCreated":
      return `Kontakt „${event.data.name}“ angelegt`;
    case "ContactChanged": {
      const fields = Object.entries(contactLabels)
        .filter(([key]) => event.data[key as keyof typeof contactLabels] !== undefined)
        .map(([, label]) => label);
      return `Kontakt ${contactName(before, event.data.contactId)}: ${fields.join(", ")} geändert`;
    }
    case "ContactArchived":
      return `Kontakt ${contactName(before, event.data.contactId)} archiviert`;
    case "ContactRestored":
      return `Kontakt ${contactName(before, event.data.contactId)} wiederhergestellt`;
    case "ContactMerged":
      return `Kontakt ${contactName(before, event.data.contactId)} mit ${contactName(before, event.data.intoId)} zusammengeführt`;
    case "DiaryEntryCreated":
      return `Tageseintrag ${datum(event.data.date)} angelegt`;
    case "DiaryEntryChanged": {
      const parts = event.data.text !== undefined ? ["Text"] : [];
      for (const fieldId of Object.keys(event.data.fields ?? {})) {
        parts.push(before.fields.get(fieldId)?.label ?? "?");
      }
      return `Tageseintrag ${datum(event.data.date)} geändert (${parts.join(", ")})`;
    }
    case "DiaryEntryArchived":
      return `Tageseintrag ${datum(event.data.date)} archiviert`;
    case "DiaryEntryRestored":
      return `Tageseintrag ${datum(event.data.date)} wiederhergestellt`;
    case "NoteCreated":
      return `Gesprächsnotiz „${event.data.title}“ zum ${datum(event.data.date)} angelegt`;
    case "NoteChanged":
      return `Gesprächsnotiz ${noteTitle(before, event.data.noteId)} geändert`;
    case "NoteArchived":
      return `Gesprächsnotiz ${noteTitle(before, event.data.noteId)} archiviert`;
    case "NoteRestored":
      return `Gesprächsnotiz ${noteTitle(before, event.data.noteId)} wiederhergestellt`;
    case "FieldDefined":
      return `Tagebuchfeld „${event.data.label}“ angelegt`;
    case "FieldChanged": {
      const label = before.fields.get(event.data.fieldId)?.label ?? "?";
      if (event.data.hidden !== undefined) {
        return `Tagebuchfeld „${label}“ ${event.data.hidden ? "ausgeblendet" : "eingeblendet"}`;
      }
      return `Tagebuchfeld „${label}“ geändert`;
    }
    case "FieldMoved":
      return `Tagebuchfeld „${before.fields.get(event.data.fieldId)?.label ?? "?"}“ umsortiert`;
    case "WeatherRecorded": {
      const { date, condition, tMin, tMax, manual, provisional } = event.data;
      const values = `${condition}, ${tMin ?? "?"} bis ${tMax ?? "?"} °C`;
      const action = manual ? "korrigiert" : "abgerufen";
      return `Wetter für ${datum(date)} ${action}: ${values}${provisional ? " (vorläufig)" : ""}`;
    }
  }
}
