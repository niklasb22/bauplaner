import { z } from "zod";
import type { EventData } from "../events.ts";
import { euro, toCents } from "../money.ts";
import { type Command, defineCommand } from "../registry.ts";
import { PROJECT_STREAM } from "../state.ts";

export const projectCommands: Command[] = [
  defineCommand({
    name: "einstellungen_aendern",
    title: "Projekteinstellungen ändern",
    description:
      "Ändert Projektname, Projektstart und/oder Baustellenort. Beispiel: projektstart '2027-03-01'. " +
      "null entfernt Datum oder Ort. Koordinaten eines Orts findet ort_suchen.",
    input: z.object({
      name: z.string().trim().min(1).max(200).optional().describe("Neuer Projektname"),
      projektstart: z.iso.date().nullable().optional().describe("Datum im Format JJJJ-MM-TT"),
      ort: z
        .object({
          name: z.string().trim().min(1).max(200),
          breite: z.number().min(-90).max(90),
          laenge: z.number().min(-180).max(180),
        })
        .nullable()
        .optional()
        .describe("Baustellenort für das Wetter"),
      warnschwelleProzent: z
        .number()
        .min(0)
        .max(1000)
        .optional()
        .describe("Kostenwarnung ab diesem Aufschlag auf Schätzung × Fortschritt"),
      warnschwelleBetrag: euro.optional().describe("und ab diesem Mindestbetrag in Euro"),
      erwarteteVersion: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe("Version aus projekt_uebersicht. Weicht sie ab, wird die Änderung abgelehnt."),
    }),
    handle(state, input) {
      const data: EventData<"ProjectSettingsChanged"> = {};
      if (input.name !== undefined && input.name !== state.project.name) data.name = input.name;
      if (input.projektstart !== undefined && input.projektstart !== state.project.startDate) {
        data.startDate = input.projektstart;
      }
      if (input.ort !== undefined) {
        const next = input.ort && {
          name: input.ort.name,
          latitude: input.ort.breite,
          longitude: input.ort.laenge,
        };
        if (JSON.stringify(next) !== JSON.stringify(state.project.location)) data.location = next;
      }
      const warning = state.costWarning;
      if (input.warnschwelleProzent !== undefined && input.warnschwelleProzent !== warning.percent) {
        data.costWarningPercent = input.warnschwelleProzent;
      }
      if (
        input.warnschwelleBetrag !== undefined &&
        toCents(input.warnschwelleBetrag) !== warning.minimumCents
      ) {
        data.costWarningMinimumCents = toCents(input.warnschwelleBetrag);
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
