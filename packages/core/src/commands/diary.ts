import { z } from "zod";
import { DomainError } from "../errors.ts";
import { type EventData, type FieldValue, fieldType } from "../events.ts";
import { type Command, defineCommand, type NewEvent } from "../registry.ts";
import type { FieldDefinition, State } from "../state.ts";
import { resolveContact } from "../tree.ts";
import { contactRef, expectedVersion } from "./shared.ts";

const date = z.iso.date().describe("Datum im Format JJJJ-MM-TT");
const markdown = z
  .string()
  .max(200_000)
  .describe(
    "Markdown. Verweise als [Name](pos:ID) auf Positionen, (doc:ID) auf Dokumente, (rechnung:ID) und " +
      "(angebot:ID); die IDs liefert verweise_lesen. Bild: ![Beschreibung](file:HASH), den Hash liefert " +
      "datei_hochladen.",
  );
const participants = z.array(contactRef).describe("Namen oder IDs von Kontakten");

const fold = (text: string) => text.trim().toLocaleLowerCase("de-DE");
const invalid = (message: string) => new DomainError("ungueltig", message);

function resolveField(state: State, ref: string): FieldDefinition {
  const field = state.fields.get(ref) ?? [...state.fields.values()].find((f) => fold(f.label) === fold(ref));
  if (!field) throw new DomainError("nicht_gefunden", `Tagebuchfeld „${ref}“ nicht gefunden`);
  return field;
}

/** Prüft einen Feldwert gegen den Typ. Leere Werte werden zu null. */
function fieldValueFor(state: State, field: FieldDefinition, value: unknown): FieldValue | null {
  if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) return null;
  const wrong = () => invalid(`Ungültiger Wert für das Feld „${field.label}“`);
  switch (field.fieldType) {
    case "text":
      if (typeof value !== "string") throw wrong();
      return value;
    case "zahl":
      if (typeof value !== "number" || !Number.isFinite(value)) throw wrong();
      return value;
    case "ja_nein":
      if (typeof value !== "boolean") throw wrong();
      return value;
    case "auswahl":
      if (typeof value !== "string" || !field.options.includes(value)) {
        throw invalid(`„${field.label}“ erlaubt nur: ${field.options.join(", ")}`);
      }
      return value;
    case "kontakte": {
      const refs = Array.isArray(value) ? value : [value];
      return refs.map((ref) => resolveContact(state, String(ref), { includeArchived: true }).id);
    }
  }
}

const participantIds = (state: State, refs: string[]) => [
  ...new Set(refs.map((ref) => resolveContact(state, ref, { includeArchived: true }).id)),
];

const resolveNote = (state: State, id: string) => {
  const note = state.notes.get(id);
  if (!note) throw new DomainError("nicht_gefunden", "Gesprächsnotiz nicht gefunden");
  return note;
};

function cleanOptions(type: string, options: string[] | undefined): string[] {
  const cleaned = [...new Set((options ?? []).map((o) => o.trim()).filter(Boolean))];
  if (type === "auswahl" && cleaned.length === 0) throw invalid("Eine Auswahlliste braucht Optionen.");
  return type === "auswahl" ? cleaned : [];
}

function assertFreeLabel(state: State, label: string, exceptId?: string) {
  if ([...state.fields.values()].some((f) => f.id !== exceptId && fold(f.label) === fold(label))) {
    throw invalid(`Es gibt schon ein Feld namens „${label}“.`);
  }
}

/** Archivieren und Wiederherstellen von Einträgen und Notizen. */
function archiveCommands(): Command[] {
  return [true, false].flatMap((archive) => {
    const verb = archive ? "archivieren" : "wiederherstellen";
    return [
      defineCommand({
        name: `tagebuch_${verb}`,
        title: `Tageseintrag ${verb}`,
        description: archive
          ? "Blendet den Tageseintrag eines Tages aus. Nichts wird gelöscht."
          : "Holt einen archivierten Tageseintrag zurück.",
        input: z.object({ datum: date, erwarteteVersion: expectedVersion }),
        handle(state, input) {
          const entry = state.diary.get(input.datum);
          if (!entry) throw new DomainError("nicht_gefunden", "Für diesen Tag gibt es keinen Eintrag.");
          if (entry.archived === archive) return [];
          return [
            {
              streamId: `diary-${input.datum}`,
              type: archive ? "DiaryEntryArchived" : "DiaryEntryRestored",
              data: { date: input.datum },
              expectedVersion: input.erwarteteVersion,
            },
          ];
        },
      }),
      defineCommand({
        name: `notiz_${verb}`,
        title: `Gesprächsnotiz ${verb}`,
        description: archive
          ? "Blendet eine Gesprächsnotiz aus. Nichts wird gelöscht."
          : "Holt eine archivierte Gesprächsnotiz zurück.",
        input: z.object({ notiz: z.string().describe("ID der Notiz"), erwarteteVersion: expectedVersion }),
        handle(state, input) {
          const note = resolveNote(state, input.notiz);
          if (note.archived === archive) return [];
          return [
            {
              streamId: `note-${note.id}`,
              type: archive ? "NoteArchived" : "NoteRestored",
              data: { noteId: note.id },
              expectedVersion: input.erwarteteVersion,
            },
          ];
        },
      }),
    ];
  });
}

export const diaryCommands: Command[] = [
  defineCommand({
    name: "tagebuch_schreiben",
    title: "Tageseintrag schreiben",
    description:
      "Legt den Tageseintrag eines Tages an oder ändert ihn. 'text' ersetzt den ganzen Text, " +
      "'anhaengen' ergänzt einen Absatz. Beispiel: datum '2027-04-02', anhaengen 'Decke betoniert.', " +
      'felder {"Anwesende Firmen": ["Müller Bau"]}. Die Felder zeigt felder_lesen.',
    input: z.object({
      datum: date,
      text: markdown.optional(),
      anhaengen: markdown.optional(),
      felder: z
        .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()]))
        .optional()
        .describe("Werte nach Feldname oder ID, null entfernt einen Wert"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input): NewEvent[] {
      if (input.text !== undefined && input.anhaengen !== undefined) {
        throw invalid("Entweder 'text' oder 'anhaengen', nicht beides.");
      }
      const entry = state.diary.get(input.datum);
      if (entry?.archived) throw invalid("Der Eintrag ist archiviert. Bitte zuerst wiederherstellen.");
      const appended = input.anhaengen && [entry?.text, input.anhaengen].filter(Boolean).join("\n\n");
      const text = input.text ?? (appended || undefined);

      const fields: Record<string, FieldValue | null> = {};
      for (const [ref, raw] of Object.entries(input.felder ?? {})) {
        const field = resolveField(state, ref);
        const value = fieldValueFor(state, field, raw);
        if (JSON.stringify(value) !== JSON.stringify(entry?.fields[field.id] ?? null))
          fields[field.id] = value;
      }

      const stream = { streamId: `diary-${input.datum}`, expectedVersion: input.erwarteteVersion };
      if (!entry) {
        const values = Object.entries(fields).filter(
          (pair): pair is [string, FieldValue] => pair[1] !== null,
        );
        return [
          {
            ...stream,
            type: "DiaryEntryCreated",
            data: { date: input.datum, text: text ?? "", fields: Object.fromEntries(values) },
          },
        ];
      }
      const data: EventData<"DiaryEntryChanged"> = { date: input.datum };
      if (text !== undefined && text !== entry.text) data.text = text;
      if (Object.keys(fields).length > 0) data.fields = fields;
      if (data.text === undefined && !data.fields) return [];
      return [{ ...stream, type: "DiaryEntryChanged", data }];
    },
  }),
  defineCommand({
    name: "notiz_anlegen",
    title: "Gesprächsnotiz anlegen",
    description: "Legt eine Gesprächsnotiz zu einem Tag an.",
    input: z.object({
      datum: date,
      titel: z.string().trim().min(1).max(200),
      teilnehmer: participants.optional(),
      text: markdown.optional(),
    }),
    handle(state, input, { newId }) {
      const noteId = newId();
      return [
        {
          streamId: `note-${noteId}`,
          type: "NoteCreated",
          data: {
            noteId,
            date: input.datum,
            title: input.titel,
            participantIds: participantIds(state, input.teilnehmer ?? []),
            text: input.text ?? "",
          },
        },
      ];
    },
  }),
  defineCommand({
    name: "notiz_aendern",
    title: "Gesprächsnotiz ändern",
    description: "Ändert Titel, Datum, Teilnehmer oder Text einer Gesprächsnotiz.",
    input: z.object({
      notiz: z.string().describe("ID der Notiz"),
      datum: date.optional(),
      titel: z.string().trim().min(1).max(200).optional(),
      teilnehmer: participants.optional(),
      text: markdown.optional(),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const note = resolveNote(state, input.notiz);
      const data: EventData<"NoteChanged"> = { noteId: note.id };
      if (input.datum !== undefined && input.datum !== note.date) data.date = input.datum;
      if (input.titel !== undefined && input.titel !== note.title) data.title = input.titel;
      if (input.text !== undefined && input.text !== note.text) data.text = input.text;
      if (input.teilnehmer !== undefined) {
        const ids = participantIds(state, input.teilnehmer);
        if (ids.join() !== note.participantIds.join()) data.participantIds = ids;
      }
      if (Object.keys(data).length === 1) return [];
      return [
        { streamId: `note-${note.id}`, type: "NoteChanged", data, expectedVersion: input.erwarteteVersion },
      ];
    },
  }),
  ...archiveCommands(),
  defineCommand({
    name: "feld_anlegen",
    title: "Tagebuchfeld anlegen",
    description:
      "Legt ein strukturiertes Feld für Tageseinträge an, z. B. 'Anwesende Firmen' vom Typ 'kontakte'. " +
      "Der Typ lässt sich später nicht ändern.",
    input: z.object({
      bezeichnung: z.string().trim().min(1).max(100),
      typ: fieldType,
      optionen: z.array(z.string()).optional().describe("Nur für den Typ 'auswahl'"),
    }),
    handle(state, input, { newId }) {
      assertFreeLabel(state, input.bezeichnung);
      const fieldId = newId();
      return [
        {
          streamId: `field-${fieldId}`,
          type: "FieldDefined",
          data: {
            fieldId,
            label: input.bezeichnung,
            fieldType: input.typ,
            options: cleanOptions(input.typ, input.optionen),
          },
        },
      ];
    },
  }),
  defineCommand({
    name: "feld_aendern",
    title: "Tagebuchfeld ändern",
    description:
      "Benennt ein Feld um, ändert Optionen, blendet es aus oder ein, oder sortiert es. " +
      "Erfasste Werte bleiben erhalten.",
    input: z.object({
      feld: z.string().describe("Bezeichnung oder ID"),
      bezeichnung: z.string().trim().min(1).max(100).optional(),
      optionen: z.array(z.string()).optional(),
      ausgeblendet: z.boolean().optional(),
      index: z.number().int().nonnegative().optional().describe("Neuer Platz ab 0"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const field = resolveField(state, input.feld);
      const events: NewEvent[] = [];
      const stream = { streamId: `field-${field.id}`, expectedVersion: input.erwarteteVersion };
      const data: EventData<"FieldChanged"> = { fieldId: field.id };
      if (input.bezeichnung !== undefined && input.bezeichnung !== field.label) {
        assertFreeLabel(state, input.bezeichnung, field.id);
        data.label = input.bezeichnung;
      }
      if (input.optionen !== undefined) {
        const options = cleanOptions(field.fieldType, input.optionen);
        if (options.join("\n") !== field.options.join("\n")) data.options = options;
      }
      if (input.ausgeblendet !== undefined && input.ausgeblendet !== field.hidden) {
        data.hidden = input.ausgeblendet;
      }
      if (Object.keys(data).length > 1) events.push({ ...stream, type: "FieldChanged", data });
      if (input.index !== undefined) {
        const index = Math.min(input.index, state.fieldOrder.length - 1);
        if (index !== state.fieldOrder.indexOf(field.id)) {
          events.push({ ...stream, type: "FieldMoved", data: { fieldId: field.id, index } });
        }
      }
      return events;
    },
  }),
  defineCommand({
    name: "wetter_korrigieren",
    title: "Wetter von Hand eintragen",
    description:
      "Trägt das Wetter eines Tages von Hand ein oder korrigiert es. Korrigierte Werte werden nie " +
      "automatisch überschrieben.",
    input: z.object({
      datum: date,
      wetterlage: z.string().trim().min(1).max(100).optional(),
      tMin: z.number().min(-60).max(60).nullable().optional().describe("Tiefsttemperatur in °C"),
      tMax: z.number().min(-60).max(60).nullable().optional().describe("Höchsttemperatur in °C"),
      niederschlagMm: z.number().min(0).max(1000).nullable().optional(),
      windMaxKmh: z.number().min(0).max(500).nullable().optional(),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const old = state.weather.get(input.datum);
      const pick = (next: number | null | undefined, previous: number | null | undefined) =>
        next !== undefined ? next : (previous ?? null);
      const data = {
        date: input.datum,
        condition: input.wetterlage ?? old?.condition ?? "unbekannt",
        tMin: pick(input.tMin, old?.tMin),
        tMax: pick(input.tMax, old?.tMax),
        precipitationMm: pick(input.niederschlagMm, old?.precipitationMm),
        windMaxKmh: pick(input.windMaxKmh, old?.windMaxKmh),
        provisional: false,
        manual: true,
      };
      return [
        {
          streamId: `weather-${input.datum}`,
          type: "WeatherRecorded",
          data,
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
];
