import { z } from "zod";
import { berlinDate } from "../diary.ts";
import { DomainError } from "../errors.ts";
import { type Command, defineCommand, type NewEvent } from "../registry.ts";
import type { State, Task } from "../state.ts";
import { resolveTask } from "../tasks.ts";
import { resolveContact, resolvePosition } from "../tree.ts";
import { contactRef, expectedVersion, positionRef } from "./shared.ts";

const stream = (taskId: string) => `task-${taskId}`;
const title = z.string().trim().min(1).max(200);
const text = z.string().max(20_000).describe("Markdown. Verweise als [Name](art:ID), siehe verweise_lesen.");
const due = z.iso.date().describe("Zieltermin im Format JJJJ-MM-TT");
const taskRef = z.string().describe("ID oder Titel einer Aufgabe");
const position = positionRef.describe("Position, um die es geht (ID, Name oder Pfad)");
const contact = contactRef.describe("Kontakt, mit dem die Aufgabe zu tun hat");

const done = z.iso.date().describe("Tag der Erledigung im Format JJJJ-MM-TT");

/** Abhaken an einem Tag (null: wieder öffnen); nichts, wenn es schon so ist. */
function completion(task: Task, date: string | null, expectedVersion?: number): NewEvent[] {
  if (date === (task.doneDate ?? null)) return [];
  if (date && date > berlinDate()) {
    throw new DomainError("ungueltig", "Eine Aufgabe lässt sich nicht für einen Tag in der Zukunft abhaken.");
  }
  if (task.invoiceId) {
    if (task.archived) throw new DomainError("ungueltig", "Die Rechnung ist archiviert.");
    return [
      {
        streamId: `invoice-${task.invoiceId}`,
        type: "InvoiceChanged",
        data: { invoiceId: task.invoiceId, paidDate: date, status: date ? "bezahlt" : "offen" },
        expectedVersion,
      },
    ];
  }
  return [
    date
      ? { streamId: stream(task.id), type: "TaskCompleted", data: { taskId: task.id, date }, expectedVersion }
      : { streamId: stream(task.id), type: "TaskReopened", data: { taskId: task.id }, expectedVersion },
  ];
}

/** Position und Kontakt als IDs; null entfernt, undefined lässt unverändert. */
const links = (state: State, input: { position?: string | null; kontakt?: string | null }) => ({
  ...(input.position !== undefined && {
    positionId: input.position && resolvePosition(state, input.position, { includeHidden: true }).id,
  }),
  ...(input.kontakt !== undefined && {
    contactId: input.kontakt && resolveContact(state, input.kontakt, { includeArchived: true }).id,
  }),
});

export const taskCommands: Command[] = [
  defineCommand({
    name: "aufgabe_anlegen",
    title: "Aufgabe anlegen",
    description:
      "Legt eine Aufgabe an, z. B. „Daten an die Bank schicken“. Mit Zieltermin erscheint sie im Tagebuch " +
      "und bleibt ab diesem Tag auf der heutigen Seite, bis sie erledigt ist. Mit Position und Kontakt " +
      "steht sie auch dort.",
    input: z.object({
      titel: title,
      beschreibung: text.optional(),
      termin: due.optional(),
      position: position.optional(),
      kontakt: contact.optional(),
    }),
    handle(state, input, { newId }) {
      const { positionId = null, contactId = null } = links(state, input);
      const taskId = newId();
      return [
        {
          streamId: stream(taskId),
          type: "TaskCreated",
          data: {
            taskId,
            title: input.titel,
            description: input.beschreibung ?? "",
            dueDate: input.termin ?? null,
            ...(positionId && { positionId }),
            ...(contactId && { contactId }),
          },
        },
      ];
    },
  }),
  defineCommand({
    name: "aufgabe_aendern",
    title: "Aufgabe ändern",
    description:
      "Ändert Titel, Beschreibung, Zieltermin, Position, Kontakt oder den Tag der Erledigung, etwa wenn eine " +
      "Aufgabe nachträglich abgehakt wurde. Bei Zahlungsaufgaben ist nur der Bezahltag änderbar.",
    input: z.object({
      aufgabe: taskRef,
      titel: title.optional(),
      beschreibung: text.optional(),
      termin: due.nullable().optional().describe("null entfernt den Zieltermin"),
      position: position.nullable().optional().describe("null entfernt die Position"),
      kontakt: contact.nullable().optional().describe("null entfernt den Kontakt"),
      erledigtAm: done.nullable().optional().describe("null öffnet die Aufgabe wieder"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const task = resolveTask(state, input.aufgabe);
      if (
        task.invoiceId &&
        [input.titel, input.beschreibung, input.termin, input.position, input.kontakt].some(
          (v) => v !== undefined,
        )
      ) {
        throw new DomainError("ungueltig", "Bitte die Angaben direkt an der Rechnung ändern.");
      }
      const { positionId, contactId } = links(state, input);
      const changes = {
        ...(input.titel !== undefined && input.titel !== task.title && { title: input.titel }),
        ...(input.beschreibung !== undefined &&
          input.beschreibung !== task.description && { description: input.beschreibung }),
        ...(input.termin !== undefined && input.termin !== task.dueDate && { dueDate: input.termin }),
        ...(positionId !== undefined && positionId !== task.positionId && { positionId }),
        ...(contactId !== undefined && contactId !== task.contactId && { contactId }),
      };
      return [
        ...(Object.keys(changes).length > 0
          ? [
              {
                streamId: stream(task.id),
                type: "TaskChanged" as const,
                data: { taskId: task.id, ...changes },
                expectedVersion: input.erwarteteVersion,
              },
            ]
          : []),
        ...(input.erledigtAm !== undefined ? completion(task, input.erledigtAm, input.erwarteteVersion) : []),
      ];
    },
  }),
  defineCommand({
    name: "aufgabe_erledigen",
    title: "Aufgabe erledigen",
    description:
      "Hakt eine Aufgabe ab. Bei Zahlungsaufgaben wird die Rechnung als bezahlt markiert. Die Aufgabe steht im Tagebuch beim Tag der Erledigung.",
    input: z.object({
      aufgabe: taskRef,
      datum: done.optional().describe("Tag der Erledigung, ohne Angabe heute"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const task = resolveTask(state, input.aufgabe);
      // Ein erneut gesendetes Abhaken darf einen früheren Bezahltag nicht auf heute verschieben.
      if (task.invoiceId && task.doneDate && !input.datum) return [];
      return completion(task, input.datum ?? berlinDate(), input.erwarteteVersion);
    },
  }),
  defineCommand({
    name: "aufgabe_oeffnen",
    title: "Aufgabe wieder öffnen",
    description: "Nimmt die Erledigung zurück. Bei Zahlungsaufgaben wird die Rechnung wieder offen.",
    input: z.object({ aufgabe: taskRef, erwarteteVersion: expectedVersion }),
    handle(state, input) {
      return completion(resolveTask(state, input.aufgabe), null, input.erwarteteVersion);
    },
  }),
  ...[true, false].map((archive) =>
    defineCommand({
      name: `aufgabe_${archive ? "archivieren" : "wiederherstellen"}`,
      title: `Aufgabe ${archive ? "archivieren" : "wiederherstellen"}`,
      description: archive
        ? "Blendet eine Aufgabe aus, etwa wenn sie sich erübrigt hat. Nichts wird gelöscht."
        : "Holt eine archivierte Aufgabe zurück.",
      input: z.object({ aufgabe: taskRef, erwarteteVersion: expectedVersion }),
      handle(state, input) {
        const task = resolveTask(state, input.aufgabe);
        if (task.invoiceId)
          throw new DomainError(
            "ungueltig",
            "Zahlungsaufgaben werden mit der Rechnung archiviert und wiederhergestellt.",
          );
        if (task.archived === archive) return [];
        return [
          {
            streamId: stream(task.id),
            type: archive ? "TaskArchived" : "TaskRestored",
            data: { taskId: task.id },
            expectedVersion: input.erwarteteVersion,
          },
        ];
      },
    }),
  ),
];
