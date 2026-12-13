import fsp from "node:fs/promises";
import PostalMime, { type Address, type Email } from "postal-mime";

/** Größere Dateien bleiben normale Dateien, sie müssten ganz in den Speicher. */
export const MAX_MAIL = 50 * 1024 * 1024;

export const looksLikeMail = (name: string, mimeType: string) =>
  mimeType === "message/rfc822" || /\.eml$/i.test(name);

const address = (a: Address): string =>
  a.group ? a.group.map(address).join(", ") : a.name ? `${a.name} <${a.address}>` : (a.address ?? "");

export const parseMail = async (file: string): Promise<Email> => PostalMime.parse(await fsp.readFile(file));

/** Kopfdaten, oder null, wenn die Datei gar keine E-Mail ist. */
export async function mailHeaders(file: string) {
  const mail = await parseMail(file);
  if (!mail.from && !mail.messageId) return null;
  const sent = mail.date ? new Date(mail.date) : null;
  return {
    messageId: mail.messageId?.trim() || null,
    inReplyTo: mail.inReplyTo?.trim() || null,
    references: mail.references?.match(/<[^<>\s]+>/g) ?? [],
    from: mail.from ? address(mail.from) : "unbekannt",
    to: (mail.to ?? []).map(address),
    cc: (mail.cc ?? []).map(address),
    subject: mail.subject?.trim() ?? "",
    sentAt: sent && !Number.isNaN(sent.getTime()) ? sent.toISOString() : null,
  };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", apos: "'" };

/** Manche Programme schicken nur HTML. Für Anzeige und Druck reicht daraus der reine Text. */
function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, code: string) => {
      if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? all;
      const point = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return point <= 0x10ffff ? String.fromCodePoint(point) : all;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

export const mailText = (mail: Email): string =>
  (mail.text?.trim() ? mail.text : htmlToText(mail.html ?? "")).trim();

/** Im Text eingebettete Bilder kommen aus den Anhängen, sonst wird nichts nachgeladen. */
export function mailHtml(mail: Email): string | null {
  if (!mail.html) return null;
  return mail.html.replace(/cid:([^"')\s>]+)/gi, (all, id: string) => {
    const found = mail.attachments.find((a) => a.contentId === `<${id}>`);
    if (!found?.mimeType.startsWith("image/")) return all;
    const content = Buffer.from(found.content as ArrayBuffer);
    return `data:${found.mimeType};base64,${content.toString("base64")}`;
  });
}
