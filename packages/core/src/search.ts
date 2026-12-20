// Was die Suche findet: ein Eintrag je Position, Kontakt, Dokument, Chat-Tag, Angebot, Rechnung,
// Tageseintrag, Gesprächsnotiz, Wissensseite und Aufgabe. Dateiinhalte (PDF, E-Mail) ergänzt der Server.
import { chatDays } from "./chat.ts";
import { formatFieldValue } from "./diary.ts";
import { offerTitle } from "./documentQueries.ts";
import { allTasks } from "./paymentTasks.ts";
import type { State } from "./state.ts";
import { isHidden, positionPath } from "./tree.ts";
import { wikiHidden } from "./wiki.ts";

export type SearchKind =
  | "position"
  | "kontakt"
  | "dokument"
  | "chat"
  | "angebot"
  | "rechnung"
  | "tag"
  | "notiz"
  | "wissen"
  | "aufgabe";

export interface SearchEntry {
  /** Eindeutig über alle Arten. */
  key: string;
  art: SearchKind;
  id: string;
  titel: string;
  untertitel: string;
  text: string;
  datum: string | null;
  /** Bei Chats der Tag, zu dem der Treffer springt. */
  anker: string | null;
  /** Datei, deren Text dazugehört (PDF, E-Mail). */
  datei: string | null;
}

/** Ein Stück Text, markiert, wenn es zu einem Suchbegriff passt. */
export interface Marked {
  text: string;
  treffer?: true;
}

export interface SearchHit {
  art: SearchKind;
  id: string;
  titel: Marked[];
  untertitel: string;
  auszug: Marked[];
  datum: string | null;
  anker: string | null;
}

const german = (iso: string) => iso.split("-").reverse().join(".");

/** Verweise wie „[Dach](pos:…)“ und Bilder sollen nicht mit ihren IDs gefunden werden. */
const plain = (markdown: string) =>
  markdown
    .replace(/!\[([^\]]*)\]\(file:[0-9a-f]+\)/g, "$1")
    .replace(/\]\((?:pos|doc|rechnung|angebot|wiki|aufgabe):[0-9a-f-]+\)/g, "]")
    .replace(/[*_#>`]+/g, " ");

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join("\n");

export function searchEntries(state: State): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const add = (entry: Omit<SearchEntry, "key" | "datum" | "anker" | "datei"> & Partial<SearchEntry>) =>
    entries.push({
      key: `${entry.art}:${entry.id}${entry.anker ? `:${entry.anker}` : ""}`,
      datum: null,
      anker: null,
      datei: null,
      ...entry,
    });
  const contact = (id: string | null) => (id ? (state.contacts.get(id)?.name ?? "") : "");
  const path = (id: string) => {
    const position = state.positions.get(id);
    return position ? positionPath(state, position) : "";
  };

  for (const p of state.positions.values()) {
    if (isHidden(state, p)) continue;
    const parent = p.parentId ? path(p.parentId) : "";
    add({
      art: "position",
      id: p.id,
      titel: p.name,
      untertitel: parent,
      text: join(plain(p.description), contact(p.contactId)),
    });
  }
  for (const c of state.contacts.values()) {
    if (c.archived) continue;
    add({
      art: "kontakt",
      id: c.id,
      titel: c.name,
      untertitel: c.contactPerson,
      text: join(...c.phones, ...c.emails, c.note),
    });
  }
  for (const d of state.documents.values()) {
    if (d.archived) continue;
    const mail = state.mails.get(d.fileHash);
    const chat = state.chats.get(d.fileHash);
    const kind = mail ? "E-Mail" : chat ? "WhatsApp-Chat" : d.plan ? "Plan" : "Dokument";
    add({
      art: "dokument",
      id: d.id,
      titel: d.title,
      untertitel: `${kind} vom ${german(d.date)}`,
      text: join(
        plain(d.description),
        mail && [mail.from, ...mail.to, ...mail.cc, mail.subject].join(" "),
        ...d.positionIds.map(path),
      ),
      datum: d.date,
      // Ein Chat ist schon je Tag erfasst.
      datei: chat ? null : d.fileHash,
    });
    if (!chat) continue;
    for (const [day, messages] of chatDays(chat)) {
      add({
        art: "chat",
        id: d.id,
        titel: d.title,
        untertitel: `WhatsApp am ${german(day)}`,
        text: messages.map((m) => join(m.from && `${m.from}:`, m.text, m.attachment)).join("\n"),
        datum: day,
        anker: day,
      });
    }
  }
  for (const o of state.offers.values()) {
    if (o.archived) continue;
    add({
      art: "angebot",
      id: o.id,
      titel: offerTitle(state, o),
      untertitel: `Angebot vom ${german(o.date)}`,
      text: join(path(o.positionId), o.note),
      datum: o.date,
      datei: o.fileHash,
    });
  }
  for (const i of state.invoices.values()) {
    if (i.archived) continue;
    add({
      art: "rechnung",
      id: i.id,
      titel: `Rechnung ${contact(i.contactId)}${i.number ? ` ${i.number}` : ""}`,
      untertitel: i.date ? `Rechnung vom ${german(i.date)}` : "Rechnung",
      text: join(i.note, ...i.shares.map((s) => path(s.positionId))),
      datum: i.date,
      datei: i.fileHash,
    });
  }
  for (const entry of state.diary.values()) {
    if (entry.archived) continue;
    const fields = Object.entries(entry.fields).flatMap(([id, value]) => {
      const field = state.fields.get(id);
      return field ? [`${field.label}: ${formatFieldValue(state, field, value)}`] : [];
    });
    add({
      art: "tag",
      id: entry.date,
      titel: `Tagebuch ${german(entry.date)}`,
      untertitel: "Tageseintrag",
      text: join(plain(entry.text), ...fields),
      datum: entry.date,
    });
  }
  for (const n of state.notes.values()) {
    if (n.archived) continue;
    add({
      art: "notiz",
      id: n.id,
      titel: n.title,
      untertitel: `Gesprächsnotiz vom ${german(n.date)}`,
      text: join(plain(n.text), ...n.participantIds.map(contact)),
      datum: n.date,
    });
  }
  for (const page of state.pages.values()) {
    if (wikiHidden(state, page)) continue;
    add({ art: "wissen", id: page.id, titel: page.title, untertitel: "Wissen", text: plain(page.text) });
  }
  for (const t of allTasks(state)) {
    if (t.archived) continue;
    add({
      art: "aufgabe",
      id: t.id,
      titel: t.title,
      untertitel: t.doneDate ? `Aufgabe, erledigt am ${german(t.doneDate)}` : "Aufgabe",
      text: join(plain(t.description), t.positionId && path(t.positionId), contact(t.contactId)),
      datum: t.dueDate,
    });
  }
  return entries;
}

/**
 * Klein, ohne Umlaute und Akzente, ß als ss. So liegt „Mueller“ nur einen Tippfehler neben „Müller“
 * und „Wasner“ einen neben „Wäßner“.
 */
export const foldTerm = (term: string): string =>
  term.toLocaleLowerCase("de").replace(/ß/g, "ss").normalize("NFKD").replace(/\p{M}/gu, "");

/** Der gefaltete Text und zu jedem seiner Zeichen die Stelle im Original. */
function folded(text: string): { text: string; at: number[] } {
  let out = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const part = foldTerm(text[i]!);
    out += part;
    for (let k = 0; k < part.length; k++) at.push(i);
  }
  return { text: out, at };
}

/** Wortanfänge im Text, an denen ein Begriff steht, als Bereiche im Original. */
function ranges(text: string, terms: string[]): [number, number][] {
  const { text: plainText, at } = folded(text);
  const found: [number, number][] = [];
  for (const term of terms) {
    if (!term) continue;
    let from = plainText.indexOf(term);
    while (from >= 0) {
      const wordStart = from === 0 || !/[\p{L}\p{N}]/u.test(plainText[from - 1]!);
      // Im Wort nur längere Begriffe, etwa der hintere Teil eines zusammengesetzten Worts.
      if (wordStart || term.length >= 4) {
        // Bis zum Wortende markieren, auch wenn nur der Anfang passt.
        let end = from + term.length;
        while (end < plainText.length && /[\p{L}\p{N}]/u.test(plainText[end]!)) end++;
        found.push([at[from]!, at[end - 1]! + 1]);
      }
      from = plainText.indexOf(term, from + 1);
    }
  }
  return found.sort((a, b) => a[0] - b[0]);
}

/** Teilt den Text in markierte und unmarkierte Stücke. */
export function markTerms(text: string, terms: string[]): Marked[] {
  const parts: Marked[] = [];
  let at = 0;
  for (const [start, end] of ranges(text, terms)) {
    if (end <= at) continue;
    const from = Math.max(start, at);
    if (from > at) parts.push({ text: text.slice(at, from) });
    parts.push({ text: text.slice(from, end), treffer: true });
    at = end;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

/** Ein Ausschnitt um den ersten Treffer, Zeilenumbrüche als Leerzeichen. */
export function searchExcerpt(text: string, terms: string[], length = 180): Marked[] {
  const flat = text.replace(/\s+/g, " ").trim();
  const first = ranges(flat, terms)[0];
  if (!first)
    return flat ? [{ text: flat.length > length ? `${flat.slice(0, length).trimEnd()} …` : flat }] : [];
  let start = Math.max(0, first[0] - Math.floor(length / 3));
  // Nicht mitten im Wort beginnen.
  if (start > 0) {
    const space = flat.indexOf(" ", start);
    start = space >= 0 && space < first[0] ? space + 1 : start;
  }
  const end = Math.min(flat.length, start + length);
  const piece = `${start > 0 ? "… " : ""}${flat.slice(start, end)}${end < flat.length ? " …" : ""}`;
  return markTerms(piece, terms);
}
