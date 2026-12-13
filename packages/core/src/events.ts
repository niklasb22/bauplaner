import { z } from "zod";

export type EventSource = "ui" | "mcp" | "system";

export interface EventMeta {
  source: EventSource;
  client?: string;
  correlationId: string;
}

/** Ein Ereignis, wie es gespeichert ist. Gespeicherte Ereignisse werden nie umgeschrieben. */
export interface StoredEvent {
  seq: number;
  id: string;
  streamId: string;
  streamVersion: number;
  type: string;
  schemaVersion: number;
  data: unknown;
  meta: EventMeta;
  recordedAt: string;
}

interface EventDefinition {
  /** Aktuelle Schema-Version. Neue Ereignisse werden immer in dieser Version geschrieben. */
  version: number;
  schema: z.ZodType;
  /** upcasters[n] hebt Daten der Version n auf Version n + 1. */
  upcasters: Record<number, (data: unknown) => unknown>;
}

const define = <S extends z.ZodType>(
  version: number,
  schema: S,
  upcasters: EventDefinition["upcasters"] = {},
) => ({ version, schema, upcasters });

export const eventDefinitions = {
  ProjectSettingsChanged: define(
    1,
    z.object({ name: z.string().optional(), startDate: z.iso.date().nullable().optional() }),
  ),
  FileStored: define(
    1,
    z.object({
      hash: z.string().regex(/^[0-9a-f]{64}$/),
      name: z.string(),
      mimeType: z.string(),
      size: z.number().int().nonnegative(),
    }),
  ),
};

export type EventType = keyof typeof eventDefinitions;
export type EventData<T extends EventType> = z.infer<(typeof eventDefinitions)[T]["schema"]>;

/** Ereignis in der aktuellen Form, nach dem Upcasting. */
export type DomainEvent = {
  [T in EventType]: Omit<StoredEvent, "type" | "data"> & { type: T; data: EventData<T> };
}[EventType];

export class DomainEventError extends Error {
  constructor(event: StoredEvent, reason: string) {
    super(`Ereignis #${event.seq} (${event.type} v${event.schemaVersion}) nicht lesbar: ${reason}`);
    this.name = "DomainEventError";
  }
}

export function upcastEvent(event: StoredEvent): DomainEvent {
  if (!Object.hasOwn(eventDefinitions, event.type)) {
    throw new DomainEventError(event, "unbekannter Ereignistyp (stammt er aus einer neueren Version?)");
  }
  const definition: EventDefinition = eventDefinitions[event.type as EventType];
  if (event.schemaVersion > definition.version) {
    throw new DomainEventError(event, "Schema-Version ist neuer als diese App");
  }
  let data = event.data;
  for (let version = event.schemaVersion; version < definition.version; version++) {
    const upcaster = definition.upcasters[version];
    if (!upcaster) throw new DomainEventError(event, `Upcaster für Version ${version} fehlt`);
    data = upcaster(data);
  }
  const parsed = definition.schema.safeParse(data);
  if (!parsed.success) throw new DomainEventError(event, z.prettifyError(parsed.error));
  return { ...event, type: event.type, data: parsed.data } as DomainEvent;
}
