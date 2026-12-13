import { z } from "zod";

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
