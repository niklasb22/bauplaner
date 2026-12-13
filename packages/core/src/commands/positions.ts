import { z } from "zod";
import { DomainError } from "../errors.ts";
import { type DomainEvent, type EventData, positionStatus } from "../events.ts";
import { type Command, defineCommand, type NewEvent } from "../registry.ts";
import { hasCycle } from "../schedule.ts";
import { applyEvent, type Position, type State } from "../state.ts";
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

function dateChanges(
  state: State,
  position: Position,
  input: { fruehestens?: string | null; istStart?: string | null; istEnde?: string | null },
) {
  const changed: Omit<EventData<"PositionDatesChanged">, "positionId"> = {};
  const { fruehestens, istStart, istEnde } = input;
  if (fruehestens !== undefined && fruehestens !== position.earliestStart)
    changed.earliestStart = fruehestens;
  if (istStart !== undefined && istStart !== position.actualStart) changed.actualStart = istStart;
  if (istEnde !== undefined && istEnde !== position.actualEnd) changed.actualEnd = istEnde;

  const actual = changed.actualStart || changed.actualEnd;
  if (actual && activeChildren(state, position.id).length > 0) {
    throw new DomainError(
      "ungueltig",
      `„${position.name}“ hat Unterpositionen. Ist-Termine werden dort erfasst.`,
    );
  }
  const start = changed.actualStart === undefined ? position.actualStart : changed.actualStart;
  const end = changed.actualEnd === undefined ? position.actualEnd : changed.actualEnd;
  if (start && end && end < start) {
    throw new DomainError("ungueltig", "Das Ist-Ende darf nicht vor dem Ist-Start liegen.");
  }
  return changed;
}

/** Beim Umhängen erbt die Position andere Abhängigkeiten. Daraus darf kein Kreis entstehen. */
function assertNoNewCycle(state: State, positionId: string, parentId: string | null) {
  const next = structuredClone(state);
  applyEvent(next, {
    type: "PositionMoved",
    data: { positionId, parentId, index: 0 },
    streamId: stream(positionId),
    streamVersion: 0,
    seq: 0,
  } as DomainEvent);
  if (!hasCycle(state) && hasCycle(next)) {
    throw new DomainError(
      "ungueltig",
      "Dort ergäbe sich mit den Abhängigkeiten ein Kreis. Bitte zuerst die Abhängigkeit entfernen.",
    );
  }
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
      fruehestens: z.iso.date().nullable().optional().describe("Start frühestens am, null entfernt"),
      istStart: z.iso.date().nullable().optional().describe("Tatsächlicher Start"),
      istEnde: z.iso.date().nullable().optional().describe("Tatsächliches Ende"),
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
      const dates = dateChanges(state, position, input);
      const events: NewEvent[] = [];
      const target = { streamId: stream(position.id), expectedVersion: input.erwarteteVersion };
      if (Object.keys(changes).length > 0) {
        events.push({ ...target, type: "PositionChanged", data: { positionId: position.id, ...changes } });
      }
      if (Object.keys(dates).length > 0) {
        events.push({ ...target, type: "PositionDatesChanged", data: { positionId: position.id, ...dates } });
      }
      return events;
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
      if (parentId !== position.parentId) assertNoNewCycle(state, position.id, parentId);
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
