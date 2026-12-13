import { z } from "zod";
import { berlinDate } from "../diary.ts";
import { type Command, defineCommand } from "../registry.ts";
import { resolveTask } from "../tasks.ts";
import { expectedVersion } from "./shared.ts";

const stream = (taskId: string) => `task-${taskId}`;
const title = z.string().trim().min(1).max(200);
const text = z.string().max(20_000).describe("Markdown. Verweise als [Name](art:ID), siehe verweise_lesen.");
const due = z.iso.date().describe("Zieltermin im Format JJJJ-MM-TT");
const taskRef = z.string().describe("ID oder Titel einer Aufgabe");

export const taskCommands: Command[] = [
  defineCommand({
    name: "aufgabe_anlegen",
    title: "Aufgabe anlegen",
    description:
      "Legt eine Aufgabe an, z. B. „Daten an die Bank schicken“. Mit Zieltermin erscheint sie im Tagebuch " +
      "und bleibt ab diesem Tag auf der heutigen Seite, bis sie erledigt ist.",
    input: z.object({ titel: title, beschreibung: text.optional(), termin: due.optional() }),
    handle(_state, input, { newId }) {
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
          },
        },
      ];
    },
  }),
  defineCommand({
    name: "aufgabe_aendern",
    title: "Aufgabe ändern",
    description: "Ändert Titel, Beschreibung oder Zieltermin.",
    input: z.object({
      aufgabe: taskRef,
      titel: title.optional(),
      beschreibung: text.optional(),
      termin: due.nullable().optional().describe("null entfernt den Zieltermin"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const task = resolveTask(state, input.aufgabe);
      const changes = {
        ...(input.titel !== undefined && input.titel !== task.title && { title: input.titel }),
        ...(input.beschreibung !== undefined &&
          input.beschreibung !== task.description && { description: input.beschreibung }),
        ...(input.termin !== undefined && input.termin !== task.dueDate && { dueDate: input.termin }),
      };
      if (Object.keys(changes).length === 0) return [];
      return [
        {
          streamId: stream(task.id),
          type: "TaskChanged",
          data: { taskId: task.id, ...changes },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "aufgabe_erledigen",
    title: "Aufgabe erledigen",
    description: "Hakt eine Aufgabe ab. Sie steht danach im Tagebuch beim Tag der Erledigung.",
    input: z.object({
      aufgabe: taskRef,
      datum: z.iso.date().optional().describe("Tag der Erledigung, ohne Angabe heute"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const task = resolveTask(state, input.aufgabe);
      const date = input.datum ?? berlinDate();
      if (task.doneDate === date) return [];
      return [
        {
          streamId: stream(task.id),
          type: "TaskCompleted",
          data: { taskId: task.id, date },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "aufgabe_oeffnen",
    title: "Aufgabe wieder öffnen",
    description: "Nimmt die Erledigung zurück.",
    input: z.object({ aufgabe: taskRef, erwarteteVersion: expectedVersion }),
    handle(state, input) {
      const task = resolveTask(state, input.aufgabe);
      if (!task.doneDate) return [];
      return [
        {
          streamId: stream(task.id),
          type: "TaskReopened",
          data: { taskId: task.id },
          expectedVersion: input.erwarteteVersion,
        },
      ];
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
