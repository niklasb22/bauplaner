import type { Contact, Document, State } from "./state.ts";

/** Eine Nachricht aus einem WhatsApp-Export. Ohne `from` ist es ein Hinweis von WhatsApp selbst. */
export interface ChatMessage {
  date: string;
  time: string;
  from: string | null;
  /** Vom Exportierenden selbst („Du“). */
  me: boolean;
  text: string;
  /** Die Nachricht, auf die geantwortet wird. */
  quote: { from: string; text: string } | null;
  /** Art eines nicht mitexportierten Anhangs, z. B. „Dokument“ oder „Bild“. */
  attachment: string | null;
}

export interface ParsedChat {
  title: string;
  /** Lokale Zeit im Format JJJJ-MM-TTTHH:MM. */
  exportedAt: string | null;
  messages: ChatMessage[];
}

/** Größere Dateien bleiben normale Dateien. */
export const MAX_CHAT = 10 * 1024 * 1024;

export const looksLikeChat = (name: string, mimeType: string) =>
  /\.(md|markdown|txt)$/i.test(name) || mimeType === "text/markdown" || mimeType === "text/plain";

const MONTHS = [
  "januar",
  "februar",
  "märz",
  "april",
  "mai",
  "juni",
  "juli",
  "august",
  "september",
  "oktober",
  "november",
  "dezember",
];

const pad = (n: number | string) => String(n).padStart(2, "0");

/** „5. Dezember 2026“ als 2026-12-05, sonst null. */
function germanDate(text: string): string | null {
  const match = /^(\d{1,2})\.\s*(\p{L}+)\s+(\d{4})$/u.exec(text.trim());
  if (!match) return null;
  const month = MONTHS.indexOf(match[2]!.toLocaleLowerCase("de")) + 1;
  if (month === 0) return null;
  return `${match[3]}-${pad(month)}-${pad(match[1]!)}`;
}

const ATTACHMENTS =
  /^\[(Dokument|Datei|Bild|Foto|Video|Audio|Sprachnachricht|Sticker|GIF|Kontakt|Standort)\]\s*/;

/** Zerlegt den Text einer Nachricht in Zitat, Anhang und eigentlichen Text. */
function messageBody(raw: string): Pick<ChatMessage, "text" | "quote" | "attachment"> {
  let text = raw.replace(/^\n+/, "").replace(/\s+$/, "");
  let quote: ChatMessage["quote"] = null;
  if (text.startsWith("> _")) {
    const lines = text.split("\n");
    const end = lines.findIndex((line) => line.trimEnd().endsWith("_"));
    if (end >= 0) {
      const quoted = lines
        .slice(0, end + 1)
        .join("\n")
        .replace(/^> _/, "")
        .replace(/_\s*$/, "");
      const colon = quoted.indexOf(": ");
      quote =
        colon > 0 && colon < 80
          ? { from: quoted.slice(0, colon), text: quoted.slice(colon + 2).trim() }
          : { from: "", text: quoted.trim() };
      text = lines
        .slice(end + 1)
        .join("\n")
        .trim();
    }
  }
  const attachment = ATTACHMENTS.exec(text);
  if (attachment) text = text.slice(attachment[0].length);
  return { text, quote, attachment: attachment?.[1] ?? null };
}

/**
 * Liest einen WhatsApp-Export im Markdown-Format („# WhatsApp-Chat-Export: Name“, Tage als „## 5. Dezember
 * 2026“, Nachrichten als „[14:45] **Name:** Text“). Liefert null, wenn der Text keiner ist.
 */
export function parseWhatsAppChat(input: string): ParsedChat | null {
  const lines = input.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");
  const first = lines.findIndex((line) => line.trim() !== "");
  const heading = /^#\s+WhatsApp-Chat-Export:\s*(.+?)\s*$/.exec(lines[first] ?? "");
  if (!heading) return null;

  let exportedAt: string | null = null;
  const messages: ChatMessage[] = [];
  let date: string | null = null;
  let current: { time: string; from: string | null; system: boolean; body: string[] } | null = null;

  const flush = () => {
    if (!current || !date) {
      current = null;
      return;
    }
    let raw = current.body.join("\n");
    if (current.system) raw = raw.trim().replace(/^__/, "").replace(/__$/, "");
    const from = current.system ? null : current.from;
    messages.push({ date, time: current.time, from, me: from === "Du", ...messageBody(raw) });
    current = null;
  };
  const nextContent = (index: number) => lines.slice(index + 1).find((line) => line.trim() !== "");

  for (let i = first + 1; i < lines.length; i++) {
    const line = lines[i]!;
    const exported = /^Exportdatum:\s*(.+?)\s+um\s+(\d{1,2}):(\d{2})\s*$/.exec(line);
    if (exported && messages.length === 0 && !current) {
      const day = germanDate(exported[1]!);
      if (day) exportedAt = `${day}T${pad(exported[2]!)}:${exported[3]}`;
      continue;
    }
    // Ein Trennstrich vor dem nächsten Tag oder am Ende gehört nicht zur Nachricht.
    if (line.trim() === "---") {
      const next = nextContent(i);
      if (next === undefined || /^##\s/.test(next)) {
        flush();
        continue;
      }
    }
    const day = /^##\s+(.+)$/.exec(line);
    if (day && germanDate(day[1]!)) {
      flush();
      date = germanDate(day[1]!);
      continue;
    }
    const start = /^\[(\d{1,2}):(\d{2})\]\s?(.*)$/.exec(line);
    if (start && date) {
      flush();
      const time = `${pad(start[1]!)}:${start[2]}`;
      const rest = start[3]!;
      const sender = /^\*\*(.+?):\*\*\s?(.*)$/.exec(rest);
      if (sender) current = { time, from: sender[1]!.trim(), system: false, body: [sender[2]!] };
      else current = { time, from: null, system: true, body: [rest] };
      continue;
    }
    current?.body.push(line);
  }
  flush();
  return { title: heading[1]!, exportedAt, messages };
}

/** Die anderen Teilnehmer, in der Reihenfolge ihrer ersten Nachricht. */
export const chatParticipants = (chat: Pick<ParsedChat, "messages">): string[] => [
  ...new Set(chat.messages.flatMap((m) => (m.from && !m.me ? [m.from] : []))),
];

const normalName = (name: string) => name.toLocaleLowerCase("de").replace(/\s+/g, " ").trim();
/** Rufnummer ohne Vorwahl-Präfix, damit +49 170 … und 0170 … gleich sind. */
const normalPhone = (phone: string) => {
  const digits = phone
    .replace(/\D/g, "")
    .replace(/^(00)?49/, "")
    .replace(/^0/, "");
  return digits.length >= 6 ? digits : null;
};

/** Ein Chat gehört zu einem Kontakt, wenn ein Teilnehmer so heißt wie er oder sein Ansprechpartner oder seine Nummer hat. */
export function isChatOf(contact: Contact, chat: Pick<ParsedChat, "title" | "messages">): boolean {
  const names = new Set([contact.name, contact.contactPerson].filter(Boolean).map(normalName));
  const phones = new Set(contact.phones.map(normalPhone).filter(Boolean));
  return [chat.title, ...chatParticipants(chat)].some((participant) => {
    const phone = normalPhone(participant);
    return names.has(normalName(participant)) || (phone !== null && phones.has(phone));
  });
}

export const contactsOfChat = (state: State, chat: Pick<ParsedChat, "title" | "messages">): Contact[] =>
  [...state.contacts.values()].filter((c) => !c.archived && isChatOf(c, chat));

/** Die Kontakte eines abgelegten Chats: von Hand zugeordnet, sonst nach Name oder Nummer erkannt. */
export function chatContacts(state: State, document: Document, chat: ParsedChat): Contact[] {
  if (document.contactIds.length === 0) return contactsOfChat(state, chat);
  return document.contactIds.flatMap((id) => {
    const contact = state.contacts.get(id);
    return contact ? [contact] : [];
  });
}

/** Abgelegte, nicht archivierte Chats mit ihrer aktuellen Fassung. */
export const chatDocuments = (state: State) =>
  [...state.documents.values()].flatMap((document) => {
    const chat = state.chats.get(document.fileHash);
    return chat && !document.archived ? [{ document, chat }] : [];
  });

/** Der Chat, den ein Dokument gerade enthält, sonst undefined. */
export const chatOf = (state: State, document: Document) => state.chats.get(document.fileHash);

/** Tag der letzten Nachricht, sonst der Export. */
export const lastChatDay = (chat: ParsedChat): string | null =>
  chat.messages.at(-1)?.date ?? chat.exportedAt?.slice(0, 10) ?? null;

/** Gekürzter Text der Nachrichten eines Tages, für Listen. */
export const chatPreview = (messages: ChatMessage[], length = 140): string => {
  const text = messages
    .filter((m) => m.from)
    .map((m) => `${m.from}: ${m.attachment ? `[${m.attachment}] ` : ""}${m.text}`)
    .join(" · ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
};

/** Eine Nachricht, wie Oberfläche und MCP sie bekommen. */
export interface ChatMessageInfo {
  datum: string;
  zeit: string;
  /** null bei Hinweisen von WhatsApp selbst. */
  von: string | null;
  ich: boolean;
  text: string;
  zitat: { von: string; text: string } | null;
  anhang: string | null;
}

export const chatMessageInfo = (m: ChatMessage): ChatMessageInfo => ({
  datum: m.date,
  zeit: m.time,
  von: m.from,
  ich: m.me,
  text: m.text,
  zitat: m.quote && { von: m.quote.from, text: m.quote.text },
  anhang: m.attachment,
});

export interface ChatInfo {
  /** Name des Chats im Export, meist der Partner. */
  name: string;
  teilnehmer: string[];
  nachrichten: number;
  von: string | null;
  bis: string | null;
  exportiert: string | null;
  /** Von Hand zugeordnet, sonst die, zu denen ein Teilnehmer passt. */
  kontakte: { id: string; name: string }[];
  /** Ob die Kontakte von Hand zugeordnet sind. */
  vonHand: boolean;
}

export const chatInfo = (state: State, document: Document, chat: ParsedChat): ChatInfo => ({
  name: chat.title,
  teilnehmer: chatParticipants(chat),
  nachrichten: chat.messages.filter((m) => m.from).length,
  von: chat.messages[0]?.date ?? null,
  bis: chat.messages.at(-1)?.date ?? null,
  exportiert: chat.exportedAt,
  kontakte: chatContacts(state, document, chat).map((c) => ({ id: c.id, name: c.name })),
  vonHand: document.contactIds.length > 0,
});

/** Die Nachrichten eines Chats nach Tagen. */
export function chatDays(chat: ParsedChat): Map<string, ChatMessage[]> {
  const days = new Map<string, ChatMessage[]>();
  for (const message of chat.messages) days.set(message.date, [...(days.get(message.date) ?? []), message]);
  return days;
}
