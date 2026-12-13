import { z } from "zod";
import { DomainError } from "../errors.ts";
import { type Command, defineCommand } from "../registry.ts";
import { hasCycle } from "../schedule.ts";
import { ancestry, resolvePosition } from "../tree.ts";
import { positionRef } from "./shared.ts";

/** Eigener Strom, damit ein offenes Positionsformular dadurch nicht in Konflikt gerät. */
const stream = (positionId: string) => `schedule-${positionId}`;

export const scheduleCommands: Command[] = [
  defineCommand({
    name: "abhaengigkeit_setzen",
    title: "Abhängigkeit setzen",
    description:
      "Legt fest, dass eine Position erst nach dem Ende einer anderen beginnt, oder ändert die Wartezeit. " +
      "Gilt bei übergeordneten Positionen für alles darunter. " +
      "Beispiel: position 'Bodenbelag', vorgaenger 'Estrich', wartetage 21.",
    input: z.object({
      position: positionRef.describe("Nachfolger"),
      vorgaenger: positionRef,
      wartetage: z
        .number()
        .int()
        .min(0)
        .max(3650)
        .default(0)
        .describe("Kalendertage zwischen Ende und Start"),
    }),
    handle(state, input) {
      const position = resolvePosition(state, input.position);
      const predecessor = resolvePosition(state, input.vorgaenger);
      const related = (a: typeof position, b: typeof position) =>
        ancestry(state, a).some((p) => p.id === b.id);
      if (related(position, predecessor) || related(predecessor, position)) {
        throw new DomainError(
          "ungueltig",
          "Eine Position kann nicht von sich selbst, ihrer übergeordneten oder einer Unterposition abhängen.",
        );
      }
      const current = position.predecessors.find((p) => p.id === predecessor.id);
      if (current?.lagDays === input.wartetage) return [];
      if (!current) {
        const next = structuredClone(state);
        next.positions.get(position.id)!.predecessors.push({ id: predecessor.id, lagDays: input.wartetage });
        if (!hasCycle(state) && hasCycle(next)) {
          throw new DomainError(
            "ungueltig",
            `Das ergäbe einen Kreis: „${predecessor.name}“ hängt bereits von „${position.name}“ ab.`,
          );
        }
      }
      return [
        {
          streamId: stream(position.id),
          type: "DependencySet",
          data: { positionId: position.id, predecessorId: predecessor.id, lagDays: input.wartetage },
        },
      ];
    },
  }),
  defineCommand({
    name: "abhaengigkeit_entfernen",
    title: "Abhängigkeit entfernen",
    description: "Entfernt die Abhängigkeit einer Position von einem Vorgänger.",
    input: z.object({ position: positionRef, vorgaenger: positionRef }),
    handle(state, input) {
      const position = resolvePosition(state, input.position, { includeHidden: true });
      const predecessor = resolvePosition(state, input.vorgaenger, { includeHidden: true });
      if (!position.predecessors.some((p) => p.id === predecessor.id)) return [];
      return [
        {
          streamId: stream(position.id),
          type: "DependencyRemoved",
          data: { positionId: position.id, predecessorId: predecessor.id },
        },
      ];
    },
  }),
];
