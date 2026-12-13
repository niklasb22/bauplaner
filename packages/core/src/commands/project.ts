import { z } from "zod";
import { type Command, defineCommand } from "../registry.ts";
import { PROJECT_STREAM } from "../state.ts";

export const projectCommands: Command[] = [
  defineCommand({
    name: "einstellungen_aendern",
    title: "Projekteinstellungen ändern",
    description:
      "Ändert den Projektnamen und/oder den Projektstart. Beispiel: projektstart '2027-03-01'. " +
      "projektstart null entfernt das Datum.",
    input: z.object({
      name: z.string().trim().min(1).max(200).optional().describe("Neuer Projektname"),
      projektstart: z.iso.date().nullable().optional().describe("Datum im Format JJJJ-MM-TT"),
      erwarteteVersion: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe("Version aus projekt_uebersicht. Weicht sie ab, wird die Änderung abgelehnt."),
    }),
    handle(state, input) {
      const data: { name?: string; startDate?: string | null } = {};
      if (input.name !== undefined && input.name !== state.project.name) data.name = input.name;
      if (input.projektstart !== undefined && input.projektstart !== state.project.startDate) {
        data.startDate = input.projektstart;
      }
      if (Object.keys(data).length === 0) return [];
      return [
        {
          streamId: PROJECT_STREAM,
          type: "ProjectSettingsChanged",
          data,
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
];
