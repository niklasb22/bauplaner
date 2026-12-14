// Prüfregeln über den Datenbestand. Jede Regel meldet, was nachgepflegt werden sollte.
import { z } from "zod";
import { chatContacts, chatDocuments } from "./chat.ts";
import { contactAddresses, mailAddresses } from "./mail.ts";
import { defineQuery, type Query } from "./registry.ts";
import { standFields } from "./stand.ts";
import type { State } from "./state.ts";

export type Warning = AddressWarning | ChatWarning;

/** Ein abgelegter WhatsApp-Chat, zu dem kein Kontakt gehört. */
export interface ChatWarning {
  regel: "chat_ohne_kontakt";
  dokumentId: string;
  titel: string;
  /** Name des Chats im Export, meist der Partner. */
  name: string;
  datum: string;
}

export interface AddressWarning {
  regel: "adresse_ohne_kontakt";
  adresse: string;
  /** Anzeigename aus der E-Mail, falls es einen gibt. */
  name: string;
  /** Die E-Mails mit dieser Adresse, neueste zuerst. */
  mails: { dokumentId: string; titel: string; datum: string }[];
}

const displayName = (entries: string[], address: string): string => {
  for (const entry of entries) {
    const [, name, found] = /^\s*"?([^"<]+?)"?\s*<([^<>]+)>/.exec(entry) ?? [];
    if (found?.trim().toLowerCase() === address) return name!;
  }
  return "";
};

/** Adressen aus abgelegten E-Mails, zu denen es keinen Kontakt gibt. */
function unknownAddresses(state: State): AddressWarning[] {
  // Auch archivierte Kontakte sind bekannt, sie sollen nicht erneut angemahnt werden.
  const known = new Set([...state.contacts.values()].flatMap((c) => [...contactAddresses(c.emails)]));
  const found = new Map<string, AddressWarning>();
  const filed = [...state.documents.values()]
    .filter((d) => !d.archived)
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const document of filed) {
    const mail = state.mails.get(document.fileHash);
    if (!mail) continue;
    for (const address of mailAddresses(mail)) {
      if (known.has(address)) continue;
      const warning = found.get(address) ?? {
        regel: "adresse_ohne_kontakt" as const,
        adresse: address,
        name: "",
        mails: [],
      };
      warning.name ||= displayName([mail.from, ...mail.to, ...mail.cc], address);
      warning.mails.push({ dokumentId: document.id, titel: document.title, datum: document.date });
      found.set(address, warning);
    }
  }
  return [...found.values()].sort((a, b) => a.adresse.localeCompare(b.adresse));
}

/** Chats, die weder von Hand noch über Name oder Nummer zu einem Kontakt gehören. */
const chatsWithoutContact = (state: State): ChatWarning[] =>
  chatDocuments(state)
    .filter(({ document, chat }) => chatContacts(state, document, chat).length === 0)
    .map(({ document, chat }) => ({
      regel: "chat_ohne_kontakt" as const,
      dokumentId: document.id,
      titel: document.title,
      name: chat.title,
      datum: document.versions.at(-1)!.date,
    }))
    .sort((a, b) => b.datum.localeCompare(a.datum));

export const warnings = (state: State): Warning[] => [
  ...unknownAddresses(state),
  ...chatsWithoutContact(state),
];

export const warningQueries: Query[] = [
  defineQuery({
    name: "warnungen_lesen",
    title: "Datenbank-Warnungen lesen",
    description:
      "Liefert, was im Datenbestand nachgepflegt werden sollte: E-Mail-Adressen ohne Kontakt und " +
      "WhatsApp-Chats ohne Kontakt (zuordnen mit dokument_aendern und kontakte).",
    historic: true,
    input: z.object({ ...standFields }),
    run: ({ state }): Warning[] => warnings(state),
  }),
];
