// Aufgaben und ihr Erscheinen im Tagebuch.
import { z } from "zod";
import { type DiaryHit, mentionsOf } from "./diary.ts";
import { DomainError } from "./errors.ts";
import { allTasks, paymentTask } from "./paymentTasks.ts";
import { defineQuery, type Query } from "./registry.ts";
import { standFields } from "./stand.ts";
import type { State, Task } from "./state.ts";
import { positionPath } from "./tree.ts";
import { pagesMentioning, type WikiLink } from "./wiki.ts";

export interface TaskInfo {
  id: string;
  rechnungId?: string;
  titel: string;
  beschreibung: string;
  termin: string | null;
  erledigtAm: string | null;
  position: { id: string; pfad: string } | null;
  kontakt: { id: string; name: string } | null;
  archiviert: boolean;
  version: number;
}

export interface TaskDetail extends TaskInfo {
  erwaehnungen: DiaryHit[];
  wissen: WikiLink[];
}

export interface DayTask {
  id: string;
  titel: string;
  /** „geplant“ vor dem Zieltermin, „offen“ ab dann. */
  status: "geplant" | "offen" | "erledigt";
  termin: string | null;
  version: number;
}

export function resolveTask(state: State, ref: string): Task {
  const byId = state.tasks.get(ref);
  if (byId) return byId;
  const invoice = state.invoices.get(ref);
  if (invoice && invoice.status !== "erwartet") return paymentTask(state, invoice);
  const name = ref.trim().toLocaleLowerCase("de");
  const matches = [...allTasks(state)].filter((t) => !t.archived && t.title.toLocaleLowerCase("de") === name);
  if (matches.length === 1) return matches[0]!;
  if (matches.length > 1) {
    throw new DomainError("ungueltig", `Mehrere Aufgaben heißen „${ref}“, bitte die ID angeben.`);
  }
  throw new DomainError("nicht_gefunden", "Aufgabe nicht gefunden");
}

const version = (state: State, task: Task) =>
  state.streamVersions.get(task.invoiceId ? `invoice-${task.invoiceId}` : `task-${task.id}`) ?? 0;

export function taskInfo(state: State, task: Task): TaskInfo {
  const position = task.positionId ? state.positions.get(task.positionId) : undefined;
  const contact = task.contactId ? state.contacts.get(task.contactId) : undefined;
  return {
    id: task.id,
    ...(task.invoiceId && { rechnungId: task.invoiceId }),
    titel: task.title,
    beschreibung: task.description,
    termin: task.dueDate,
    erledigtAm: task.doneDate,
    position: position ? { id: position.id, pfad: positionPath(state, position) } : null,
    kontakt: contact ? { id: contact.id, name: contact.name } : null,
    archiviert: task.archived,
    version: version(state, task),
  };
}

/** Nicht archivierte Aufgaben in der Reihenfolge der Aufgabenliste. */
export function sortedTasks(state: State, keep: (task: Task) => boolean): TaskInfo[] {
  return [...allTasks(state)]
    .filter(keep)
    .sort(
      (a, b) =>
        Number(a.doneDate !== null) - Number(b.doneDate !== null) ||
        (b.doneDate ?? "").localeCompare(a.doneDate ?? "") ||
        // Ohne Zieltermin ans Ende.
        (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
        a.title.localeCompare(b.title, "de"),
    )
    .map((t) => taskInfo(state, t));
}

/**
 * Der Tag, an dem eine Aufgabe im Tagebuch steht: erledigte beim Tag der Erledigung, offene beim
 * Zieltermin. Ist der vorbei, wandert sie auf die heutige Seite, bis sie erledigt ist.
 */
function taskDay(task: Task, today: string): string | null {
  if (task.doneDate) return task.doneDate;
  if (!task.dueDate) return null;
  return task.dueDate < today ? today : task.dueDate;
}

/** Alle Aufgaben, die im Tagebuch stehen, samt ihrem Tag. Offene zuerst. */
export function diaryTasks(state: State, today: string): (DayTask & { datum: string })[] {
  return [...allTasks(state)]
    .flatMap((task) => {
      const datum = task.archived ? null : taskDay(task, today);
      if (!datum) return [];
      const status = task.doneDate ? "erledigt" : task.dueDate! > today ? "geplant" : "offen";
      const entry = { id: task.id, titel: task.title, termin: task.dueDate, version: version(state, task) };
      return [{ ...entry, datum, status: status as DayTask["status"] }];
    })
    .sort(
      (a, b) =>
        Number(a.status === "erledigt") - Number(b.status === "erledigt") ||
        (a.termin ?? "").localeCompare(b.termin ?? "") ||
        a.titel.localeCompare(b.titel, "de"),
    );
}

export const taskQueries: Query[] = [
  defineQuery({
    name: "aufgaben_lesen",
    title: "Aufgaben auflisten",
    description:
      "Liefert die Aufgaben mit Position und Kontakt: offene zuerst nach Zieltermin, danach erledigte, " +
      "die jüngsten zuerst.",
    historic: true,
    input: z.object({ mitArchivierten: z.boolean().default(false), ...standFields }),
    run({ state }, input): TaskInfo[] {
      return sortedTasks(state, (t) => input.mitArchivierten || !t.archived);
    },
  }),
  defineQuery({
    name: "aufgabe_lesen",
    title: "Aufgabe lesen",
    description: "Liefert eine Aufgabe mit den Stellen, die auf sie verweisen.",
    historic: true,
    input: z.object({ aufgabe: z.string().describe("ID oder Titel"), ...standFields }),
    run({ state }, input): TaskDetail {
      const task = resolveTask(state, input.aufgabe);
      return {
        ...taskInfo(state, task),
        erwaehnungen: mentionsOf(state, "aufgabe", task.id),
        wissen: pagesMentioning(state, "aufgabe", task.id),
      };
    },
  }),
];
