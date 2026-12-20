import { z } from "zod";
import { loanBooking, loanTerms } from "./loanModel.ts";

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

export const positionStatus = z.enum(["geplant", "beauftragt", "in_arbeit", "abgeschlossen"]);
export type PositionStatus = z.infer<typeof positionStatus>;

export const invoiceStatus = z.enum(["erwartet", "offen", "bezahlt"]);
export type InvoiceStatus = z.infer<typeof invoiceStatus>;

export const fieldType = z.enum(["text", "zahl", "ja_nein", "auswahl", "kontakte"]);
export type FieldType = z.infer<typeof fieldType>;

const fieldValue = z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]);
export type FieldValue = z.infer<typeof fieldValue>;

export const location = z.object({ name: z.string(), latitude: z.number(), longitude: z.number() });
export type Location = z.infer<typeof location>;

const weatherValues = {
  condition: z.string(),
  tMin: z.number().nullable(),
  tMax: z.number().nullable(),
  precipitationMm: z.number().nullable(),
  windMaxKmh: z.number().nullable(),
};
const weatherData = z.object(weatherValues);
export type WeatherData = z.infer<typeof weatherData>;

const id = z.uuid();
const date = z.iso.date();
const days = z.number().int().nonnegative().nullable();
const cents = z.number().int().nonnegative();
const hash = z.string().regex(/^[0-9a-f]{64}$/);
/** Stelle in einer Liste, 0 ist die erste. */
const position = z.number().int().nonnegative();
const offerFields = {
  positionId: id,
  contactId: id,
  date,
  amountCents: cents,
  fileHash: hash,
  note: z.string(),
};
const invoiceFields = {
  contactId: id,
  status: invoiceStatus,
  amountCents: cents,
  number: z.string(),
  date: date.nullable(),
  dueDate: date.nullable(),
  paidDate: date.nullable(),
  note: z.string(),
  fileHash: hash.nullable(),
  /** Aufteilung auf Positionen. */
  shares: z.array(z.object({ positionId: id, amountCents: cents })),
};
const contactFields = {
  name: z.string(),
  contactPerson: z.string(),
  phones: z.array(z.string()),
  emails: z.array(z.string()),
  note: z.string(),
  /** Bauherr. Fehlt in Ereignissen aus früheren Versionen. */
  client: z.boolean().optional(),
};

/** Eine Telefonnummer bleibt ganz; mehrere Adressen im alten E-Mail-Feld werden zu einer Liste. */
const splitEmails = (email: string): string[] =>
  (email.includes("<") ? [email] : email.split(/[,;\n]/)).map((e) => e.trim()).filter(Boolean);

/** Version 1 kannte je eine Telefonnummer und ein E-Mail-Feld, Version 2 kennt Listen. */
function contactListsV2(data: unknown): unknown {
  const { phone, email, ...rest } = data as { phone?: string; email?: string };
  return {
    ...rest,
    ...(phone !== undefined && { phones: phone.trim() ? [phone.trim()] : [] }),
    ...(email !== undefined && { emails: splitEmails(email) }),
  };
}
const documentFields = {
  title: z.string(),
  date,
  description: z.string(),
  positionIds: z.array(id),
  /** Pläne werden in Fassungen geführt und erscheinen damit im Tagebuch. */
  plan: z.boolean().optional(),
  /** Von Hand zugeordnete Kontakte eines Chats. Leer: nach Name oder Nummer. */
  contactIds: z.array(id).optional(),
};
const noteFields = {
  date,
  title: z.string(),
  participantIds: z.array(id),
  text: z.string(),
};

export const eventDefinitions = {
  LoanOffered: define(1, z.object({ loanId: id, terms: loanTerms })),
  LoanTermsChanged: define(1, z.object({ loanId: id, terms: loanTerms })),
  LoanSigned: define(1, z.object({ loanId: id })),
  LoanArchiveChanged: define(1, z.object({ loanId: id, archived: z.boolean() })),
  LoanBooked: define(1, z.object({ loanId: id, entry: loanBooking.extend({ id }) })),
  LoanReversed: define(1, z.object({ loanId: id, entryId: id })),
  ProjectSettingsChanged: define(
    3,
    z.object({
      name: z.string().optional(),
      startDate: date.nullable().optional(),
      location: location.nullable().optional(),
      costWarningPercent: z.number().nonnegative().optional(),
      costWarningMinimumCents: cents.optional(),
    }),
    // Version 2 ergänzt den Baustellenort, Version 3 die Schwellen der Kostenwarnung. Beides optional.
    { 1: (data) => data, 2: (data) => data },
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
  /** Kopfdaten einer hochgeladenen E-Mail. Der Text bleibt in der Datei. */
  MailParsed: define(
    1,
    z.object({
      hash,
      messageId: z.string().nullable(),
      inReplyTo: z.string().nullable(),
      references: z.array(z.string()),
      from: z.string(),
      to: z.array(z.string()),
      cc: z.array(z.string()),
      subject: z.string(),
      sentAt: z.iso.datetime().nullable(),
    }),
  ),
  /** Ein WhatsApp-Export samt Nachrichten. Anhänge sind nicht mitexportiert. */
  ChatParsed: define(
    1,
    z.object({
      hash,
      title: z.string(),
      exportedAt: z.string().nullable(),
      messages: z.array(
        z.object({
          date,
          time: z.string(),
          from: z.string().nullable(),
          me: z.boolean(),
          text: z.string(),
          quote: z.object({ from: z.string(), text: z.string() }).nullable(),
          attachment: z.string().nullable(),
        }),
      ),
    }),
  ),
  PositionCreated: define(
    1,
    z.object({
      positionId: id,
      name: z.string(),
      parentId: id.nullable(),
      description: z.string().optional(),
      status: positionStatus.optional(),
      durationDays: days.optional(),
      contactId: id.nullable().optional(),
      selfPerformed: z.boolean().optional(),
    }),
  ),
  PositionChanged: define(
    1,
    z.object({
      positionId: id,
      name: z.string().optional(),
      description: z.string().optional(),
      status: positionStatus.optional(),
      progress: z.number().int().min(0).max(100).optional(),
      durationDays: days.optional(),
      contactId: id.nullable().optional(),
      selfPerformed: z.boolean().optional(),
    }),
  ),
  PositionMoved: define(
    1,
    z.object({ positionId: id, parentId: id.nullable(), index: z.number().int().nonnegative() }),
  ),
  PositionArchived: define(1, z.object({ positionId: id })),
  PositionRestored: define(1, z.object({ positionId: id })),
  /** Terminvorgaben und Ist-Termine einer Position. null entfernt das Datum. */
  PositionDatesChanged: define(
    1,
    z.object({
      positionId: id,
      earliestStart: date.nullable().optional(),
      actualStart: date.nullable().optional(),
      actualEnd: date.nullable().optional(),
    }),
  ),
  DependencySet: define(
    1,
    z.object({ positionId: id, predecessorId: id, lagDays: z.number().int().nonnegative() }),
  ),
  DependencyRemoved: define(1, z.object({ positionId: id, predecessorId: id })),
  EstimateChanged: define(
    1,
    z.object({
      positionId: id,
      /** null entfernt die Schätzung. */
      amountCents: cents.nullable(),
      reason: z.string().optional(),
      offerId: id.optional(),
    }),
  ),
  OfferCreated: define(1, z.object({ offerId: id, ...offerFields })),
  OfferChanged: define(1, z.object({ offerId: id, ...z.object(offerFields).partial().shape })),
  OfferArchived: define(1, z.object({ offerId: id })),
  OfferRestored: define(1, z.object({ offerId: id })),
  /** Fassungen: Ohne index kommt die neue ans Ende und wird die aktuelle. */
  OfferVersionAdded: define(
    1,
    z.object({
      offerId: id,
      fileHash: hash,
      date,
      amountCents: cents,
      note: z.string(),
      index: position.optional(),
    }),
  ),
  OfferVersionMoved: define(1, z.object({ offerId: id, from: position, to: position })),
  InvoiceCreated: define(1, z.object({ invoiceId: id, ...invoiceFields })),
  InvoiceChanged: define(1, z.object({ invoiceId: id, ...z.object(invoiceFields).partial().shape })),
  InvoiceArchived: define(1, z.object({ invoiceId: id })),
  InvoiceRestored: define(1, z.object({ invoiceId: id })),
  DocumentCreated: define(1, z.object({ documentId: id, ...documentFields, fileHash: hash })),
  DocumentChanged: define(1, z.object({ documentId: id, ...z.object(documentFields).partial().shape })),
  DocumentVersionAdded: define(
    1,
    z.object({ documentId: id, fileHash: hash, date, note: z.string(), index: position.optional() }),
  ),
  /** Die letzte Fassung ist die aktuelle. */
  DocumentVersionMoved: define(1, z.object({ documentId: id, from: position, to: position })),
  DocumentArchived: define(1, z.object({ documentId: id })),
  DocumentRestored: define(1, z.object({ documentId: id })),
  WikiPageCreated: define(
    1,
    z.object({ pageId: id, title: z.string(), parentId: id.nullable(), text: z.string() }),
  ),
  WikiPageChanged: define(
    1,
    z.object({ pageId: id, title: z.string().optional(), text: z.string().optional() }),
  ),
  WikiPageMoved: define(
    1,
    z.object({ pageId: id, parentId: id.nullable(), index: z.number().int().nonnegative() }),
  ),
  WikiPageArchived: define(1, z.object({ pageId: id })),
  WikiPageRestored: define(1, z.object({ pageId: id })),
  TaskCreated: define(
    1,
    z.object({
      taskId: id,
      title: z.string(),
      description: z.string(),
      dueDate: date.nullable(),
      positionId: id.nullable().optional(),
      contactId: id.nullable().optional(),
    }),
  ),
  TaskChanged: define(
    1,
    z.object({
      taskId: id,
      title: z.string().optional(),
      description: z.string().optional(),
      dueDate: date.nullable().optional(),
      positionId: id.nullable().optional(),
      contactId: id.nullable().optional(),
    }),
  ),
  TaskCompleted: define(1, z.object({ taskId: id, date })),
  TaskReopened: define(1, z.object({ taskId: id })),
  TaskArchived: define(1, z.object({ taskId: id })),
  TaskRestored: define(1, z.object({ taskId: id })),
  ContactCreated: define(2, z.object({ contactId: id, ...contactFields }), { 1: contactListsV2 }),
  ContactChanged: define(2, z.object({ contactId: id, ...z.object(contactFields).partial().shape }), {
    1: contactListsV2,
  }),
  ContactArchived: define(1, z.object({ contactId: id })),
  ContactRestored: define(1, z.object({ contactId: id })),
  /** Der Kontakt geht in einem anderen auf: Alle Verweise zeigen danach dorthin, er selbst verschwindet. */
  ContactMerged: define(1, z.object({ contactId: id, intoId: id })),
  DiaryEntryCreated: define(
    1,
    z.object({ date, text: z.string(), fields: z.record(z.string(), fieldValue) }),
  ),
  DiaryEntryChanged: define(
    1,
    z.object({
      date,
      text: z.string().optional(),
      /** null entfernt den Wert eines Felds. */
      fields: z.record(z.string(), fieldValue.nullable()).optional(),
    }),
  ),
  DiaryEntryArchived: define(1, z.object({ date })),
  DiaryEntryRestored: define(1, z.object({ date })),
  NoteCreated: define(1, z.object({ noteId: id, ...noteFields })),
  NoteChanged: define(1, z.object({ noteId: id, ...z.object(noteFields).partial().shape })),
  NoteArchived: define(1, z.object({ noteId: id })),
  NoteRestored: define(1, z.object({ noteId: id })),
  FieldDefined: define(
    1,
    z.object({ fieldId: id, label: z.string(), fieldType, options: z.array(z.string()) }),
  ),
  FieldChanged: define(
    1,
    z.object({
      fieldId: id,
      label: z.string().optional(),
      options: z.array(z.string()).optional(),
      hidden: z.boolean().optional(),
    }),
  ),
  FieldMoved: define(1, z.object({ fieldId: id, index: z.number().int().nonnegative() })),
  WeatherRecorded: define(
    1,
    z.object({
      date,
      ...weatherValues,
      /** Vorhersage für den laufenden Tag, wird später durch Messwerte ersetzt. */
      provisional: z.boolean(),
      /** Von Hand korrigiert, wird nie automatisch überschrieben. */
      manual: z.boolean(),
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
