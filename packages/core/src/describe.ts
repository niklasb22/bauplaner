import type { DomainEvent, EventData, EventType, PositionStatus } from "./events.ts";
import type { State } from "./state.ts";

export type Area = "projekt" | "positionen" | "kontakte" | "dateien";

export const eventAreas: Record<EventType, Area> = {
  ProjectSettingsChanged: "projekt",
  FileStored: "dateien",
  PositionCreated: "positionen",
  PositionChanged: "positionen",
  PositionMoved: "positionen",
  PositionArchived: "positionen",
  PositionRestored: "positionen",
  ContactCreated: "kontakte",
  ContactChanged: "kontakte",
  ContactArchived: "kontakte",
  ContactRestored: "kontakte",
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
  phone: "Telefon",
  email: "E-Mail",
  note: "Notiz",
} as const;

/** Deutscher Satz für die Zeitachse. `before` ist der Zustand vor dem Ereignis. */
export function describeEvent(before: State, event: DomainEvent): string {
  switch (event.type) {
    case "ProjectSettingsChanged": {
      const parts: string[] = [];
      const { name, startDate } = event.data;
      if (name !== undefined) parts.push(`Projektname von „${before.project.name}“ auf „${name}“ geändert`);
      if (startDate !== undefined) {
        parts.push(`Projektstart von ${datum(before.project.startDate)} auf ${datum(startDate)} geändert`);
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
  }
}
