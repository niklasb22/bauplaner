import fsp from "node:fs/promises";
import { extractText, getDocumentProxy } from "unpdf";

/** Mehr braucht es für Rechnungen und Angebote nicht, und das LLM soll nicht überlaufen. */
const MAX_CHARS = 100_000;

/** Text eines PDFs für das LLM. Gescannte PDFs enthalten keinen. */
export async function extractPdfText(file: string): Promise<string> {
  try {
    const document = await getDocumentProxy(new Uint8Array(await fsp.readFile(file)));
    const { text, totalPages } = await extractText(document, { mergePages: false });
    const pages = text.map((page, i) => `--- Seite ${i + 1} von ${totalPages} ---\n${page.trim()}`);
    if (text.every((page) => !page.trim())) {
      return "Das PDF enthält keinen Text, vermutlich ist es ein Scan. Bitte die Angaben beim Nutzer erfragen.";
    }
    return pages.join("\n\n").slice(0, MAX_CHARS);
  } catch {
    return "Das PDF konnte nicht gelesen werden (beschädigt oder mit Passwort geschützt).";
  }
}
