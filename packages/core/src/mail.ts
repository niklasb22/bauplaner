// E-Mails: Verläufe bilden und zitierte Texte abtrennen.
import type { Contact, Mail, State } from "./state.ts";

const REPLY_PREFIX = /^\s*((re|aw|fwd?|wg|antw)(\[\d+\])?\s*:\s*)+/i;

export const baseSubject = (subject: string): string => subject.replace(REPLY_PREFIX, "").trim();

/**
 * Ordnet jeder Mail einen Verlauf zu. Zusammen gehört, was aufeinander antwortet. Fehlen diese Angaben,
 * zählt bei Antworten und Weiterleitungen der Betreff.
 */
export function mailThreads(mails: Mail[]): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    const up = parent.get(key);
    if (up === undefined || up === key) return key;
    const root = find(up);
    parent.set(key, root);
    return root;
  };
  const join = (a: string, b: string) => parent.set(find(a), find(b));

  for (const mail of mails) {
    const own = `mail:${mail.hash}`;
    for (const id of [mail.messageId, mail.inReplyTo, ...mail.references]) {
      if (id) join(own, `id:${id}`);
    }
  }
  const subjects = new Map<string, string>();
  // Erst die ursprünglichen Mails, damit Antworten ihren Betreff finden.
  const isReply = (mail: Mail) => REPLY_PREFIX.test(mail.subject);
  for (const mail of [...mails].sort((a, b) => Number(isReply(a)) - Number(isReply(b)))) {
    const subject = baseSubject(mail.subject).toLocaleLowerCase("de");
    if (!subject) continue;
    const known = subjects.get(subject);
    if (known === undefined) subjects.set(subject, `mail:${mail.hash}`);
    else if (isReply(mail)) join(`mail:${mail.hash}`, known);
  }
  return new Map(mails.map((mail) => [mail.hash, find(`mail:${mail.hash}`)]));
}

/** Alle Adressen einer E-Mail, klein geschrieben. */
export function mailAddresses(mail: Pick<Mail, "from" | "to" | "cc">): Set<string> {
  const addresses = [mail.from, ...mail.to, ...mail.cc].flatMap((entry) => {
    const inBrackets = [...entry.matchAll(/<([^<>]+)>/g)].map((match) => match[1]!);
    return inBrackets.length > 0 ? inBrackets : entry.split(",");
  });
  return new Set(addresses.map((address) => address.trim().toLowerCase()).filter((a) => a.includes("@")));
}

/** Die Adressen im E-Mail-Feld eines Kontakts, auch „Name <adresse>“ oder mehrere mit Komma. */
export const contactAddresses = (contact: { email: string }): Set<string> =>
  mailAddresses({ from: contact.email, to: [], cc: [] });

/** Ob eine Adresse des Kontakts als Absender, Empfänger oder Kopie vorkommt. Nie beim Bauherrn. */
export function isContactOf(contact: Contact, mail: Mail): boolean {
  if (contact.client) return false;
  const addresses = mailAddresses(mail);
  return [...contactAddresses(contact)].some((address) => addresses.has(address));
}

/** Die Kontakte einer E-Mail. */
export function contactsOfMail(state: State, mail: Mail): Contact[] {
  return [...state.contacts.values()]
    .filter((c) => !c.archived && isContactOf(c, mail))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

const QUOTE_START = [
  /^\s*>/,
  /^-{2,}\s*(Original Message|Ursprüngliche Nachricht|Originalnachricht|Weitergeleitete Nachricht|Forwarded message)/i,
  /^(Am|On) .{4,}(schrieb|wrote).*:\s*$/i,
  /^_{10,}\s*$/,
  /^(Von|From): .+/,
];

/** Trennt den angehängten Verlauf vom neuen Text einer Antwort. */
export function splitQuote(text: string): { neu: string; zitat: string } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const at = lines.findIndex((line) => QUOTE_START.some((pattern) => pattern.test(line)));
  // Ohne eigenen Text davor ist es kein Anhängsel, sondern der Inhalt.
  if (at <= 0 || !lines.slice(0, at).join("").trim()) return { neu: text.trim(), zitat: "" };
  return { neu: lines.slice(0, at).join("\n").trim(), zitat: lines.slice(at).join("\n").trim() };
}
