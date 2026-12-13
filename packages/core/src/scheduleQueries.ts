import { z } from "zod";
import { berlinDate } from "./diary.ts";
import type { PositionStatus } from "./events.ts";
import { defineQuery, type Query } from "./registry.ts";
import { type Plan, schedule } from "./schedule.ts";
import { standFields } from "./stand.ts";
import type { Position, State } from "./state.ts";
import { activeChildren, isHidden, positionPath, rollup } from "./tree.ts";

export interface Dependency {
  id: string;
  pfad: string;
  wartetage: number;
}

export interface ScheduleRow {
  id: string;
  name: string;
  pfad: string;
  uebergeordnetId: string | null;
  tiefe: number;
  hatKinder: boolean;
  /** null ohne Projektstart. */
  start: string | null;
  ende: string | null;
  /** Belegte Kalendertage, bei übergeordneten Positionen die Zeitspanne. */
  dauerTage: number | null;
  fortschritt: number;
  status: PositionStatus;
  fruehestens: string | null;
  istStart: string | null;
  istEnde: string | null;
  vorgaenger: Dependency[];
  /** Geplantes Ende liegt in der Vergangenheit, aber kein Ist-Ende und nicht abgeschlossen. */
  ueberfaellig: boolean;
  zyklus: boolean;
}

export interface Schedule {
  projektstart: string | null;
  ende: string | null;
  zeilen: ScheduleRow[];
}

export const predecessorsOf = (state: State, position: Position): Dependency[] =>
  position.predecessors.flatMap(({ id, lagDays }) => {
    const predecessor = state.positions.get(id);
    if (!predecessor || isHidden(state, predecessor)) return [];
    return [{ id, pfad: positionPath(state, predecessor), wartetage: lagDays }];
  });

export const successorsOf = (state: State, positionId: string): Dependency[] =>
  [...state.positions.values()].flatMap((p) => {
    const link = p.predecessors.find((d) => d.id === positionId);
    if (!link || isHidden(state, p)) return [];
    return [{ id: p.id, pfad: positionPath(state, p), wartetage: link.lagDays }];
  });

function row(state: State, position: Position, depth: number, plan: Plan | undefined): ScheduleRow {
  const children = activeChildren(state, position.id);
  const leaf = children.length === 0;
  const status = position.status;
  return {
    id: position.id,
    name: position.name,
    pfad: positionPath(state, position),
    uebergeordnetId: position.parentId,
    tiefe: depth,
    hatKinder: !leaf,
    start: plan?.start ?? null,
    ende: plan?.end ?? null,
    dauerTage: leaf ? position.durationDays : (plan?.days ?? null),
    fortschritt: Math.round(rollup(state, position).progress),
    status,
    fruehestens: position.earliestStart,
    istStart: leaf ? position.actualStart : null,
    istEnde: leaf ? position.actualEnd : null,
    vorgaenger: predecessorsOf(state, position),
    ueberfaellig:
      leaf && !!plan && !position.actualEnd && status !== "abgeschlossen" && plan.end < berlinDate(),
    zyklus: plan?.cycle ?? false,
  };
}

export const scheduleQueries: Query[] = [
  defineQuery({
    name: "terminplan_lesen",
    title: "Terminplan lesen",
    description:
      "Liefert alle Positionen mit berechnetem Start und Ende, Vorgängern und Ist-Terminen, " +
      "in der Reihenfolge der Baustruktur.",
    historic: true,
    input: z.object({ ...standFields }),
    run({ state }): Schedule {
      const plans = schedule(state);
      const rows: ScheduleRow[] = [];
      const visit = (parentId: string | null, depth: number) => {
        for (const position of activeChildren(state, parentId)) {
          rows.push(row(state, position, depth, plans.get(position.id)));
          visit(position.id, depth + 1);
        }
      };
      visit(null, 0);
      const ends = rows.flatMap((r) => (r.ende ? [r.ende] : [])).sort();
      return { projektstart: state.project.startDate, ende: ends.at(-1) ?? null, zeilen: rows };
    },
  }),
];
