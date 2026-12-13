import type { z } from "zod";
import type { EventData, EventType, StoredEvent } from "./events.ts";
import type { State } from "./state.ts";

export type NewEvent = {
  [T in EventType]: {
    streamId: string;
    type: T;
    data: EventData<T>;
    /** Version des Objekts, die der Aufrufer zuletzt gesehen hat (Konfliktschutz). */
    expectedVersion?: number;
  };
}[EventType];

export interface QueryContext {
  state: State;
  /** Alle gespeicherten Ereignisse in Reihenfolge. */
  events(): Iterable<StoredEvent>;
}

export interface CommandContext {
  newId(): string;
}

export interface Command<S extends z.ZodObject = z.ZodObject> {
  name: string;
  title: string;
  description: string;
  input: S;
  handle(state: State, input: z.infer<S>, context: CommandContext): NewEvent[];
}

export interface Query<S extends z.ZodObject = z.ZodObject> {
  name: string;
  title: string;
  description: string;
  input: S;
  /** Kann auch gegen einen früheren Datenstand ausgeführt werden. */
  historic?: boolean;
  run(context: QueryContext, input: z.infer<S>): unknown;
}

export const defineCommand = <S extends z.ZodObject>(command: Command<S>): Command =>
  command as unknown as Command;
export const defineQuery = <S extends z.ZodObject>(query: Query<S>): Query => query as unknown as Query;
