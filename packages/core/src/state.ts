import { type DomainEvent, type PositionStatus, type StoredEvent, upcastEvent } from "./events.ts";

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
  /** Diese Position selbst wurde archiviert. Unterpositionen gelten dann mit als archiviert. */
  archived: boolean;
}

export interface Contact {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  note: string;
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
  project: { name: string; startDate: string | null };
  files: Map<string, FileInfo>;
  positions: Map<string, Position>;
  /** Reihenfolge der Unterpositionen je Elternposition. */
  children: Map<string, string[]>;
  contacts: Map<string, Contact>;
}

export const PROJECT_STREAM = "project";

export function initialState(): State {
  return {
    lastSeq: 0,
    streamVersions: new Map(),
    project: { name: "Mein Hausbau", startDate: null },
    files: new Map(),
    positions: new Map(),
    children: new Map(),
    contacts: new Map(),
  };
}

function childList(state: State, parentId: string | null): string[] {
  const key = parentId ?? ROOT;
  let list = state.children.get(key);
  if (!list) {
    list = [];
    state.children.set(key, list);
  }
  return list;
}

/** Ändert das Objekt nur, wenn es existiert. */
function patch<T extends object>(map: Map<string, T>, key: string, changes: Partial<T>): void {
  const current = map.get(key);
  if (current) Object.assign(current, changes);
}

export function applyEvent(state: State, event: DomainEvent): void {
  switch (event.type) {
    case "ProjectSettingsChanged":
      if (event.data.name !== undefined) state.project.name = event.data.name;
      if (event.data.startDate !== undefined) state.project.startDate = event.data.startDate;
      break;
    case "FileStored":
      state.files.set(event.data.hash, { ...event.data });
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
        archived: false,
      });
      childList(state, data.parentId).push(positionId);
      break;
    }
    case "PositionChanged": {
      const { positionId, ...changes } = event.data;
      patch(state.positions, positionId, changes);
      break;
    }
    case "PositionMoved": {
      const { positionId, parentId, index } = event.data;
      const position = state.positions.get(positionId);
      if (!position) break;
      const from = childList(state, position.parentId);
      from.splice(from.indexOf(positionId), 1);
      childList(state, parentId).splice(index, 0, positionId);
      position.parentId = parentId;
      break;
    }
    case "PositionArchived":
    case "PositionRestored":
      patch(state.positions, event.data.positionId, { archived: event.type === "PositionArchived" });
      break;
    case "ContactCreated": {
      const { contactId, ...data } = event.data;
      state.contacts.set(contactId, { id: contactId, archived: false, ...data });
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
  }
  state.streamVersions.set(event.streamId, event.streamVersion);
  state.lastSeq = event.seq;
}

export function replay(events: Iterable<StoredEvent>): State {
  const state = initialState();
  for (const event of events) applyEvent(state, upcastEvent(event));
  return state;
}
