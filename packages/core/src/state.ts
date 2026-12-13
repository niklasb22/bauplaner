import { type DomainEvent, type StoredEvent, upcastEvent } from "./events.ts";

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
}

export const PROJECT_STREAM = "project";

export function initialState(): State {
  return {
    lastSeq: 0,
    streamVersions: new Map(),
    project: { name: "Mein Hausbau", startDate: null },
    files: new Map(),
  };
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
  }
  state.streamVersions.set(event.streamId, event.streamVersion);
  state.lastSeq = event.seq;
}

export function replay(events: Iterable<StoredEvent>): State {
  const state = initialState();
  for (const event of events) applyEvent(state, upcastEvent(event));
  return state;
}
