import { z } from "zod";
import { type ChatMessageInfo, chatDays, chatDocuments, chatMessageInfo } from "./chat.ts";
import {
  berlinDate,
  type DiaryHit,
  diaryTexts,
  excerpt,
  formatFieldValue,
  type NoteInfo,
  noteInfo,
} from "./diary.ts";
import { DomainError } from "./errors.ts";
import type { FieldType, FieldValue } from "./events.ts";
import { imageReferences } from "./references.ts";
import { defineQuery, type Query } from "./registry.ts";
import { standFields } from "./stand.ts";
import type { State, Weather } from "./state.ts";
import { type DayTask, diaryTasks } from "./tasks.ts";

export interface FieldInfo {
  id: string;
  bezeichnung: string;
  typ: FieldType;
  optionen: string[];
  ausgeblendet: boolean;
  version: number;
}

export interface FieldEntry extends Omit<FieldInfo, "version" | "optionen"> {
  wert: FieldValue;
  anzeige: string;
}

export interface DiaryDay {
  datum: string;
  eintrag: { text: string; archiviert: boolean; version: number; felder: FieldEntry[] } | null;
  wetter: (Weather & { version: number }) | null;
  notizen: NoteInfo[];
  /** An diesem Tag geschriebene E-Mails, älteste zuerst. */
  mails: DayMail[];
  /** An diesem Tag abgelegte Planfassungen. */
  plaene: DayPlan[];
  /** WhatsApp-Nachrichten dieses Tages, je Chat. */
  chats: DayChat[];
  /** Offene Aufgaben dieses Tages zuerst, dann die erledigten. */
  aufgaben: DayTask[];
}

export interface DayPlan {
  dokumentId: string;
  titel: string;
  nummer: number;
  aenderung: string;
}

export interface DayChat {
  dokumentId: string;
  titel: string;
  nachrichten: ChatMessageInfo[];
}

export interface DayMail {
  dokumentId: string;
  betreff: string;
  von: string;
}

export interface DaySummary {
  datum: string;
  hatEintrag: boolean;
  auszug: string;
  notizen: string[];
  mails: string[];
  plaene: string[];
  /** Titel der Chats mit Nachrichten an diesem Tag. */
  chats: string[];
  aufgaben: { titel: string; status: DayTask["status"] }[];
  bilder: string[];
  wetter: { condition: string; tMax: number | null } | null;
}

const fieldInfos = (state: State): FieldInfo[] =>
  state.fieldOrder.map((id) => {
    const field = state.fields.get(id)!;
    return {
      id,
      bezeichnung: field.label,
      typ: field.fieldType,
      optionen: field.options,
      ausgeblendet: field.hidden,
      version: state.streamVersions.get(`field-${id}`) ?? 0,
    };
  });

const mailDocuments = (state: State) =>
  [...state.documents.values()]
    .flatMap((d) => {
      const mail = state.mails.get(d.fileHash);
      return mail && !d.archived ? [{ document: d, mail }] : [];
    })
    .sort((a, b) => (a.mail.sentAt ?? "").localeCompare(b.mail.sentAt ?? ""));

/** Je Chat und Tag die Nachrichten. */
const chatDayList = (state: State) =>
  chatDocuments(state).flatMap(({ document, chat }) =>
    [...chatDays(chat)].map(([datum, messages]) => ({
      datum,
      dokumentId: document.id,
      titel: document.title,
      messages,
    })),
  );

const planVersions = (state: State) =>
  [...state.documents.values()]
    .filter((d) => d.plan && !d.archived)
    .flatMap((d) =>
      d.versions.map((v, index) => ({
        datum: v.date,
        dokumentId: d.id,
        titel: d.title,
        nummer: index + 1,
        aenderung: v.note,
      })),
    );

function diaryDay(state: State, datum: string): DiaryDay {
  const entry = state.diary.get(datum);
  const weather = state.weather.get(datum);
  return {
    datum,
    eintrag: entry
      ? {
          text: entry.text,
          archiviert: entry.archived,
          version: state.streamVersions.get(`diary-${datum}`) ?? 0,
          felder: fieldInfos(state)
            .filter((field) => entry.fields[field.id] !== undefined)
            .map(({ id, bezeichnung, typ, ausgeblendet }) => {
              const wert = entry.fields[id]!;
              const anzeige = formatFieldValue(state, state.fields.get(id)!, wert);
              return { id, bezeichnung, typ, ausgeblendet, wert, anzeige };
            }),
        }
      : null,
    wetter: weather ? { ...weather, version: state.streamVersions.get(`weather-${datum}`) ?? 0 } : null,
    notizen: [...state.notes.values()]
      .filter((n) => n.date === datum && !n.archived)
      .map((n) => noteInfo(state, n)),
    mails: mailDocuments(state)
      .filter(({ document }) => document.date === datum)
      .map(({ document, mail }) => ({ dokumentId: document.id, betreff: document.title, von: mail.from })),
    plaene: planVersions(state)
      .filter((v) => v.datum === datum)
      .map(({ datum: _day, ...plan }) => plan),
    chats: chatDayList(state)
      .filter((c) => c.datum === datum)
      .map((c) => ({
        dokumentId: c.dokumentId,
        titel: c.titel,
        nachrichten: c.messages.map(chatMessageInfo),
      })),
    aufgaben: diaryTasks(state, berlinDate())
      .filter((t) => t.datum === datum)
      .map(({ datum: _day, ...task }) => task),
  };
}

export const diaryQueries: Query[] = [
  defineQuery({
    name: "tagebuch_lesen",
    title: "Tag im Bautagebuch lesen",
    description:
      "Liefert Tageseintrag, Feldwerte, Wetter und Gesprächsnotizen eines Tages. " +
      "Die Version wird beim Ändern als erwarteteVersion übergeben.",
    historic: true,
    input: z.object({ datum: z.iso.date(), ...standFields }),
    run: ({ state }, input) => diaryDay(state, input.datum),
  }),
  defineQuery({
    name: "tagebuch_liste",
    title: "Tagebuch auflisten",
    description:
      "Liefert die Tage mit Eintrag, Gesprächsnotiz, E-Mail, WhatsApp-Nachricht, Planfassung oder Aufgabe, " +
      "neueste zuerst.",
    historic: true,
    input: z.object({
      von: z.iso.date().optional(),
      bis: z.iso.date().optional(),
      limit: z.number().int().min(1).max(2000).default(60),
      ...standFields,
    }),
    run({ state }, input): DaySummary[] {
      const items = diaryTexts(state);
      const mails = mailDocuments(state);
      const plans = planVersions(state);
      const chats = chatDayList(state);
      // Erst künftige Aufgaben stehen noch nicht in der Liste.
      const tasks = diaryTasks(state, berlinDate()).filter((t) => t.status !== "geplant");
      const dates = [
        ...new Set([
          ...items.map((item) => item.datum),
          ...mails.map((m) => m.document.date),
          ...plans.map((p) => p.datum),
          ...chats.map((c) => c.datum),
          ...tasks.map((t) => t.datum),
        ]),
      ]
        .sort((a, b) => b.localeCompare(a))
        .filter((d) => (!input.von || d >= input.von) && (!input.bis || d <= input.bis))
        .slice(0, input.limit);
      return dates.map((datum) => {
        const day = items.filter((item) => item.datum === datum);
        const entry = day.find((item) => item.art === "eintrag");
        const weather = state.weather.get(datum);
        return {
          datum,
          hatEintrag: entry !== undefined,
          auszug: excerpt(entry?.text ?? ""),
          notizen: day.filter((item) => item.art === "notiz").map((item) => item.titel),
          mails: mails.filter((m) => m.document.date === datum).map((m) => m.document.title),
          plaene: plans.filter((p) => p.datum === datum).map((p) => `${p.titel} (Fassung ${p.nummer})`),
          chats: chats.filter((c) => c.datum === datum).map((c) => c.titel),
          aufgaben: tasks.filter((t) => t.datum === datum).map(({ titel, status }) => ({ titel, status })),
          bilder: day.flatMap((item) => imageReferences(item.text)),
          wetter: weather ? { condition: weather.condition, tMax: weather.tMax } : null,
        };
      });
    },
  }),
  defineQuery({
    name: "suchen",
    title: "Tagebuch durchsuchen",
    description:
      "Volltextsuche über Tageseinträge, Feldwerte und Gesprächsnotizen. Alle Wörter müssen vorkommen.",
    historic: true,
    input: z.object({
      text: z.string().trim().min(2),
      limit: z.number().int().min(1).max(200).default(50),
      ...standFields,
    }),
    run({ state }, input): DiaryHit[] {
      const words = input.text.toLocaleLowerCase("de").split(/\s+/);
      const hits: DiaryHit[] = [];
      for (const item of diaryTexts(state)) {
        const values = Object.entries(item.entry?.fields ?? {}).map(([id, value]) =>
          formatFieldValue(state, state.fields.get(id)!, value),
        );
        const haystack = [item.titel, item.text, ...values].join(" ").toLocaleLowerCase("de");
        if (!words.every((word) => haystack.includes(word))) continue;
        const { art, datum, id, titel, text } = item;
        hits.push({ art, datum, id, titel, auszug: excerpt(text, words[0]) });
        if (hits.length === input.limit) break;
      }
      return hits;
    },
  }),
  defineQuery({
    name: "notiz_lesen",
    title: "Gesprächsnotiz lesen",
    description: "Liefert eine Gesprächsnotiz.",
    historic: true,
    input: z.object({ notiz: z.string(), ...standFields }),
    run({ state }, input): NoteInfo {
      const note = state.notes.get(input.notiz);
      if (!note) throw new DomainError("nicht_gefunden", "Gesprächsnotiz nicht gefunden");
      return noteInfo(state, note);
    },
  }),
  defineQuery({
    name: "felder_lesen",
    title: "Tagebuchfelder lesen",
    description: "Liefert die benutzerdefinierten Felder für Tageseinträge.",
    historic: true,
    input: z.object({ mitAusgeblendeten: z.boolean().default(false), ...standFields }),
    run: ({ state }, input): FieldInfo[] =>
      fieldInfos(state).filter((f) => input.mitAusgeblendeten || !f.ausgeblendet),
  }),
];
