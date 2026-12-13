import { z } from "zod";
import { DomainError } from "../errors.ts";
import { type EventData, positionStatus } from "../events.ts";
import { type Command, defineCommand, type NewEvent } from "../registry.ts";
import type { Position, State } from "../state.ts";
import { activeChildren, ancestry, childrenOf, isHidden, resolveContact, resolvePosition } from "../tree.ts";
import { contactRef, expectedVersion, positionRef } from "./shared.ts";

const stream = (positionId: string) => `position-${positionId}`;

const fields = {
  beschreibung: z.string().max(20_000).optional().describe("Markdown"),
  status: positionStatus.optional(),
  dauerTage: z.number().int().min(0).max(10_000).nullable().optional().describe("Kalendertage"),
  kontakt: contactRef.nullable().optional().describe("Ausführender Kontakt, null entfernt ihn"),
  eigenleistung: z.boolean().optional().describe("Wird selbst ausgeführt. Schließt einen Kontakt aus."),
};

/** Kontakt und Eigenleistung schließen sich aus. */
function contractor(state: State, input: { kontakt?: string | null; eigenleistung?: boolean }) {
  if (input.kontakt && input.eigenleistung) {
    throw new DomainError("ungueltig", "Entweder ein Kontakt oder Eigenleistung, nicht beides.");
  }
  if (input.kontakt) return { contactId: resolveContact(state, input.kontakt).id, selfPerformed: false };
  if (input.eigenleistung) return { contactId: null, selfPerformed: true };
  return { contactId: input.kontakt === null ? null : undefined, selfPerformed: input.eigenleistung };
}

/** Entfernt nicht angegebene Werte und solche, die sich nicht ändern. */
function changesOnly(position: Position, next: Omit<EventData<"PositionChanged">, "positionId">) {
  const changed = Object.entries(next).filter(
    ([key, value]) => value !== undefined && value !== position[key as keyof Position],
  );
  return Object.fromEntries(changed) as typeof next;
}

export const positionCommands: Command[] = [
  defineCommand({
    name: "position_anlegen",
    title: "Position anlegen",
    description:
      "Legt eine Position der Baustruktur an. " +
      "Beispiel: name 'Mauerwerk EG', uebergeordnet 'Rohbau', dauerTage 15.",
    input: z.object({
      name: z.string().trim().min(1).max(200),
      uebergeordnet: positionRef.nullable().optional().describe("Elternposition, ohne Angabe oberste Ebene"),
      ...fields,
    }),
    handle(state, input, { newId }) {
      const parent = input.uebergeordnet ? resolvePosition(state, input.uebergeordnet) : null;
      const { contactId, selfPerformed } = contractor(state, input);
      const positionId = newId();
      return [
        {
          streamId: stream(positionId),
          type: "PositionCreated",
          data: {
            positionId,
            name: input.name,
            parentId: parent?.id ?? null,
            description: input.beschreibung,
            status: input.status,
            durationDays: input.dauerTage,
            contactId,
            selfPerformed,
          },
        },
      ];
    },
  }),
  defineCommand({
    name: "position_aendern",
    title: "Position ändern",
    description:
      "Ändert Felder einer Position. Fortschritt und Dauer gehen nur bei Positionen ohne Unterpositionen, " +
      "sonst werden sie berechnet. Beispiel: position 'Mauerwerk EG', fortschritt 50, status 'in_arbeit'.",
    input: z.object({
      position: positionRef,
      name: z.string().trim().min(1).max(200).optional(),
      fortschritt: z.number().int().min(0).max(100).optional().describe("Prozent"),
      ...fields,
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const position = resolvePosition(state, input.position);
      const changes = changesOnly(position, {
        name: input.name,
        description: input.beschreibung,
        status: input.status,
        progress: input.fortschritt,
        durationDays: input.dauerTage,
        ...contractor(state, input),
      });
      const computed = changes.progress !== undefined || changes.durationDays !== undefined;
      if (computed && activeChildren(state, position.id).length > 0) {
        throw new DomainError(
          "ungueltig",
          `„${position.name}“ hat Unterpositionen. Fortschritt und Dauer werden daraus berechnet.`,
        );
      }
      if (Object.keys(changes).length === 0) return [];
      return [
        {
          streamId: stream(position.id),
          type: "PositionChanged",
          data: { positionId: position.id, ...changes },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "position_verschieben",
    title: "Position verschieben",
    description:
      "Hängt eine Position um und/oder sortiert sie. " +
      "Beispiel: position 'Elektro', uebergeordnet 'Ausbau', index 0.",
    input: z.object({
      position: positionRef,
      uebergeordnet: positionRef.nullable().optional().describe("Neue Elternposition, null = oberste Ebene"),
      index: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe("Platz unter den Geschwistern ab 0, ohne Angabe ans Ende"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input): NewEvent[] {
      const position = resolvePosition(state, input.position);
      let parentId = position.parentId;
      if (input.uebergeordnet === null) parentId = null;
      else if (input.uebergeordnet !== undefined) {
        const parent = resolvePosition(state, input.uebergeordnet);
        if (ancestry(state, parent).some((p) => p.id === position.id)) {
          throw new DomainError("ungueltig", "Eine Position kann nicht in sich selbst verschoben werden.");
        }
        parentId = parent.id;
      }
      const current = childrenOf(state, position.parentId).findIndex((p) => p.id === position.id);
      const siblings = childrenOf(state, parentId).filter((p) => p.id !== position.id);
      // Der Index zählt nur sichtbare Geschwister, gespeichert wird der Platz in der vollen Liste.
      const next = siblings.filter((p) => !p.archived)[input.index ?? Number.MAX_SAFE_INTEGER];
      const index = next ? siblings.indexOf(next) : siblings.length;
      if (parentId === position.parentId && index === current) return [];
      return [
        {
          streamId: stream(position.id),
          type: "PositionMoved",
          data: { positionId: position.id, parentId, index },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "position_archivieren",
    title: "Position archivieren",
    description:
      "Blendet eine Position samt Unterpositionen aus. Nichts wird gelöscht, sie ist wiederherstellbar.",
    input: z.object({ position: positionRef, erwarteteVersion: expectedVersion }),
    handle(state, input) {
      const position = resolvePosition(state, input.position);
      return [
        {
          streamId: stream(position.id),
          type: "PositionArchived",
          data: { positionId: position.id },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "position_wiederherstellen",
    title: "Position wiederherstellen",
    description: "Holt eine archivierte Position zurück. Archivierte findet man mit positionen_lesen.",
    input: z.object({ position: positionRef, erwarteteVersion: expectedVersion }),
    handle(state, input) {
      const position = resolvePosition(state, input.position, { includeHidden: true });
      if (!position.archived) {
        if (!isHidden(state, position)) return [];
        throw new DomainError("ungueltig", "Bitte die übergeordnete archivierte Position wiederherstellen.");
      }
      return [
        {
          streamId: stream(position.id),
          type: "PositionRestored",
          data: { positionId: position.id },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
];
