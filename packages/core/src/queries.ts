import { z } from "zod";
import { describeEvent } from "./describe.ts";
import { upcastEvent } from "./events.ts";
import { defineQuery, type Query } from "./registry.ts";
import { applyEvent, initialState, PROJECT_STREAM } from "./state.ts";

export interface ProjectOverview {
  name: string;
  projektstart: string | null;
  version: number;
  anzahlDateien: number;
  standSeq: number;
}

export interface TimelineEntry {
  seq: number;
  zeitpunkt: string;
  quelle: string;
  text: string;
}

export const queries: Query[] = [
  defineQuery({
    name: "projekt_uebersicht",
    title: "Projektübersicht",
    description: "Liefert Projektname, Projektstart, aktuelle Version und Anzahl gespeicherter Dateien.",
    input: z.object({}),
    run({ state }): ProjectOverview {
      return {
        name: state.project.name,
        projektstart: state.project.startDate,
        version: state.streamVersions.get(PROJECT_STREAM) ?? 0,
        anzahlDateien: state.files.size,
        standSeq: state.lastSeq,
      };
    },
  }),
  defineQuery({
    name: "zeitachse_lesen",
    title: "Zeitachse lesen",
    description: "Liefert die letzten Änderungen als lesbare Sätze, neueste zuerst.",
    input: z.object({
      limit: z.number().int().min(1).max(500).default(50),
      vorSeq: z.number().int().positive().optional().describe("Nur Einträge vor dieser Nummer (Blättern)"),
      quelle: z.enum(["ui", "mcp", "system"]).optional().describe("Nur Änderungen aus dieser Quelle"),
    }),
    run({ events }, input): TimelineEntry[] {
      const state = initialState();
      const entries: TimelineEntry[] = [];
      for (const stored of events()) {
        const event = upcastEvent(stored);
        const matches =
          (input.vorSeq === undefined || event.seq < input.vorSeq) &&
          (input.quelle === undefined || event.meta.source === input.quelle);
        if (matches) {
          entries.push({
            seq: event.seq,
            zeitpunkt: event.recordedAt,
            quelle: event.meta.source,
            text: describeEvent(state, event),
          });
          if (entries.length > input.limit) entries.shift();
        }
        applyEvent(state, event);
      }
      return entries.reverse();
    },
  }),
];
