// Hilfsfunktionen rund um das Bautagebuch.
import type { FieldType, FieldValue } from "./events.ts";
import type { FieldDefinition, Note, State } from "./state.ts";

/** Kalendertag in der Zeitzone der Baustelle, Format JJJJ-MM-TT. */
export const berlinDate = (at: Date = new Date()): string =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(at);

/** Markdown-Verweise: `[Name](pos:<id>)` auf Positionen, `![Text](file:<hash>)` auf Bilder. */
export const positionReferences = (text: string): string[] =>
  [...text.matchAll(/\]\(pos:([0-9a-f-]{36})\)/g)].map((m) => m[1]!);

export const imageReferences = (text: string): string[] =>
  [...text.matchAll(/\]\(file:([0-9a-f]{64})\)/g)].map((m) => m[1]!);

const plain = (markdown: string): string =>
  markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*_`>~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Kurzer Textausschnitt, bei einer Suche rund um die Fundstelle. */
export function excerpt(markdown: string, term = "", length = 140): string {
  const text = plain(markdown);
  const at = term ? text.toLocaleLowerCase("de").indexOf(term.toLocaleLowerCase("de")) : 0;
  const start = Math.max(0, at - 40);
  const cut = text.slice(start, start + length);
  return `${start > 0 ? "…" : ""}${cut}${start + length < text.length ? "…" : ""}`;
}

export const fieldTypeLabels: Record<FieldType, string> = {
  text: "Text",
  zahl: "Zahl",
  ja_nein: "Ja/Nein",
  auswahl: "Auswahlliste",
  kontakte: "Kontakte",
};

/** Wert eines Felds als Text. */
export function formatFieldValue(state: State, field: FieldDefinition, value: FieldValue): string {
  if (field.fieldType === "kontakte" && Array.isArray(value)) {
    return value.map((id) => state.contacts.get(id)?.name ?? "?").join(", ");
  }
  if (typeof value === "boolean") return value ? "Ja" : "Nein";
  if (typeof value === "number") return value.toLocaleString("de-DE");
  return String(value);
}

export interface NoteInfo {
  id: string;
  datum: string;
  titel: string;
  teilnehmer: { id: string; name: string }[];
  text: string;
  archiviert: boolean;
  version: number;
}

export const noteInfo = (state: State, note: Note): NoteInfo => ({
  id: note.id,
  datum: note.date,
  titel: note.title,
  teilnehmer: note.participantIds.map((id) => ({ id, name: state.contacts.get(id)?.name ?? "?" })),
  text: note.text,
  archiviert: note.archived,
  version: state.streamVersions.get(`note-${note.id}`) ?? 0,
});

/** Fundstelle im Tagebuch, für Suche und Rückverweise. */
export interface DiaryHit {
  art: "eintrag" | "notiz";
  datum: string;
  id?: string;
  titel: string;
  auszug: string;
}

/** Alle sichtbaren Texte des Tagebuchs, neueste zuerst. */
export function diaryTexts(state: State) {
  const entries = [...state.diary.values()]
    .filter((e) => !e.archived)
    .map((e) => ({
      art: "eintrag" as const,
      datum: e.date,
      id: undefined,
      titel: "Tageseintrag",
      text: e.text,
      entry: e,
    }));
  const notes = [...state.notes.values()]
    .filter((n) => !n.archived)
    .map((n) => ({
      art: "notiz" as const,
      datum: n.date,
      id: n.id,
      titel: n.title,
      text: n.text,
      entry: undefined,
    }));
  return [...entries, ...notes].sort((a, b) => b.datum.localeCompare(a.datum));
}

export const mentionsOfPosition = (state: State, positionId: string): DiaryHit[] =>
  diaryTexts(state)
    .filter((item) => positionReferences(item.text).includes(positionId))
    .map(({ art, datum, id, titel, text }) => ({ art, datum, id, titel, auszug: excerpt(text) }));
