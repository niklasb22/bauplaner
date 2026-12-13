import { z } from "zod";

/** Zusätzliche Eingaben für Abfragen, die auch frühere Datenstände zeigen können. */
export const standFields = {
  standSeq: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Früherer Datenstand: Zustand nach der Änderung mit dieser Nummer aus der Zeitachse"),
  standDatum: z.iso.date().optional().describe("Früherer Datenstand: Zustand am Ende dieses Tages"),
};
