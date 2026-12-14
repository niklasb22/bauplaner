import { z } from "zod";
import { DomainError } from "../errors.ts";

const invalid = (message: string) => new DomainError("ungueltig", message);

export const expectedVersion = z
  .number()
  .int()
  .nonnegative()
  .optional()
  .describe("Zuletzt gelesene Version des Objekts. Weicht sie ab, wird die Änderung abgelehnt.");

export const positionRef = z
  .string()
  .min(1)
  .describe("ID, eindeutiger Name oder Pfad, z. B. 'Rohbau › Mauerwerk EG'");

export const contactRef = z.string().min(1).describe("ID oder Name eines Kontakts, z. B. 'Müller Bau'");

/** Nummer einer Fassung, 1 ist die älteste. */
export const versionNumber = z.number().int().min(1);

/**
 * Stelle für eine neue Fassung: nach der letzten, die nicht jünger ist. So landet ein nachgereichter
 * alter Stand an seinem Platz. Ohne Ergebnis kommt sie ans Ende und wird die aktuelle.
 */
export function versionIndex(versions: { date: string }[], date: string): number | undefined {
  const index = versions.findLastIndex((v) => v.date <= date) + 1;
  return index === versions.length ? undefined : index;
}

/** Lehnt eine Datei ab, die schon eine der Fassungen ist. */
export function assertNewVersion(versions: { fileHash: string }[], hash: string) {
  const index = versions.findIndex((v) => v.fileHash === hash);
  if (index === versions.length - 1) throw invalid("Diese Datei ist schon die aktuelle Fassung.");
  if (index >= 0) throw invalid(`Diese Datei ist schon Fassung ${index + 1}.`);
}

/** Prüft eine Verschiebung von Fassung zu Stelle (beide ab 1) und liefert sie ab 0, oder null ohne Änderung. */
export function versionMove(count: number, from: number, to: number) {
  for (const n of [from, to]) {
    if (n > count) throw invalid(`Es gibt nur ${count} Fassung${count === 1 ? "" : "en"}.`);
  }
  return from === to ? null : { from: from - 1, to: to - 1 };
}
