import { DomainError, type EventMeta, type StoredEvent } from "@bauplaner/core";
import Database from "better-sqlite3";

export interface EventInput {
  id: string;
  streamId: string;
  type: string;
  schemaVersion: number;
  data: unknown;
  expectedVersion?: number;
}

interface Row {
  seq: number;
  id: string;
  stream_id: string;
  stream_version: number;
  type: string;
  schema_version: number;
  data: string;
  meta: string;
  recorded_at: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  seq            INTEGER PRIMARY KEY,
  id             TEXT    NOT NULL UNIQUE,
  stream_id      TEXT    NOT NULL,
  stream_version INTEGER NOT NULL,
  type           TEXT    NOT NULL,
  schema_version INTEGER NOT NULL,
  data           TEXT    NOT NULL,
  meta           TEXT    NOT NULL,
  recorded_at    TEXT    NOT NULL,
  UNIQUE (stream_id, stream_version)
);
CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events
BEGIN SELECT RAISE(ABORT, 'Ereignisse sind unveränderlich'); END;
CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events
BEGIN SELECT RAISE(ABORT, 'Ereignisse sind unveränderlich'); END;
-- INSERT OR REPLACE würde sonst ohne DELETE-Trigger Zeilen ersetzen.
CREATE TRIGGER IF NOT EXISTS events_no_replace BEFORE INSERT ON events
WHEN EXISTS (
  SELECT 1 FROM events
  WHERE seq = NEW.seq OR id = NEW.id
     OR (stream_id = NEW.stream_id AND stream_version = NEW.stream_version)
)
BEGIN SELECT RAISE(ABORT, 'Ereignisse sind unveränderlich'); END;
`;

const toEvent = (row: Row): StoredEvent => ({
  seq: row.seq,
  id: row.id,
  streamId: row.stream_id,
  streamVersion: row.stream_version,
  type: row.type,
  schemaVersion: row.schema_version,
  data: JSON.parse(row.data),
  meta: JSON.parse(row.meta),
  recordedAt: row.recorded_at,
});

export class EventStore {
  private readonly db: Database.Database;

  /** `now` ist nur für die Demodaten austauschbar, die eine Vergangenheit brauchen. */
  constructor(
    file: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.db = new Database(file);
    // Exklusiv: Ein zweiter Prozess auf denselben Daten hätte einen veralteten Zustand im Speicher.
    this.db.pragma("locking_mode = EXCLUSIVE");
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("synchronous = FULL");
    this.db.exec(SCHEMA);
  }

  /** Schreibt alle Ereignisse in einer Transaktion: entweder alle oder keines. */
  append(inputs: EventInput[], meta: EventMeta): StoredEvent[] {
    const version = this.db.prepare<[string], { v: number }>(
      "SELECT COALESCE(MAX(stream_version), 0) AS v FROM events WHERE stream_id = ?",
    );
    return this.db.transaction(() => {
      const recordedAt = this.now().toISOString();
      let seq = this.lastSeq();
      const written: StoredEvent[] = [];
      const versions = new Map<string, number>();
      for (const input of inputs) {
        let current = versions.get(input.streamId);
        if (current === undefined) {
          current = version.get(input.streamId)!.v;
          if (input.expectedVersion !== undefined && input.expectedVersion !== current) {
            throw new DomainError(
              "konflikt",
              `Zwischenzeitlich geändert (erwartet Version ${input.expectedVersion}, aktuell ${current}). Bitte neu laden.`,
            );
          }
        }
        versions.set(input.streamId, current + 1);
        const event: StoredEvent = {
          seq: ++seq,
          id: input.id,
          streamId: input.streamId,
          streamVersion: current + 1,
          type: input.type,
          schemaVersion: input.schemaVersion,
          data: input.data,
          meta,
          recordedAt,
        };
        this.insert(event);
        written.push(event);
      }
      return written;
    })();
  }

  /** Übernimmt gespeicherte Ereignisse unverändert (nur für die Wiederherstellung). */
  import(events: StoredEvent[]): void {
    this.db.transaction(() => {
      for (const event of events) this.insert(event);
    })();
  }

  private insert(event: StoredEvent): void {
    this.db
      .prepare("INSERT INTO events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(
        event.seq,
        event.id,
        event.streamId,
        event.streamVersion,
        event.type,
        event.schemaVersion,
        JSON.stringify(event.data),
        JSON.stringify(event.meta),
        event.recordedAt,
      );
  }

  lastSeq(): number {
    return this.db.prepare<[], { s: number }>("SELECT COALESCE(MAX(seq), 0) AS s FROM events").get()!.s;
  }

  readAll(): StoredEvent[] {
    return this.db.prepare<[], Row>("SELECT * FROM events ORDER BY seq").all().map(toEvent);
  }

  close(): void {
    this.db.close();
  }
}
