// Eingefrorene Protokolle aus früheren Versionen müssen für immer lesbar bleiben.
// Bestehende Dateien in fixtures/event-logs niemals ändern, nur neue hinzufügen.
import fs from "node:fs";
import path from "node:path";
import { eventDefinitions, replay, type StoredEvent } from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import { replayStrict } from "../src/backup.ts";

const dir = path.join(import.meta.dirname, "../../../fixtures/event-logs");
const logs = fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl"));
const read = (file: string): StoredEvent[] =>
  fs
    .readFileSync(path.join(dir, file), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));

describe("Kompatibilität", () => {
  it.each(logs)("%s spielt fehlerfrei und deterministisch ab", (file) => {
    const events = read(file);
    expect(replayStrict(events)).toEqual(replay(events));
  });

  it("jeder Ereignistyp kommt in einem eingefrorenen Protokoll vor", () => {
    const covered = new Set(logs.flatMap((f) => read(f).map((e) => e.type)));
    expect([...covered].sort()).toEqual(Object.keys(eventDefinitions).sort());
  });

  it("v0.3 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v0.3.jsonl"));
    expect(state.project.location?.name).toBe("Potsdam");
    expect(state.fieldOrder.map((id) => state.fields.get(id)?.label)).toEqual(["Kran", "Helfer"]);
    expect(state.diary.get("2026-12-13")).toMatchObject({ text: "Aushub fertig.", archived: false });
    expect(Object.values(state.diary.get("2026-12-13")!.fields)).toEqual([true]);
    expect(state.weather.get("2026-12-13")).toMatchObject({ condition: "Regen", provisional: true });
    expect([...state.notes.values()]).toMatchObject([{ title: "Bauleiter", archived: false }]);
  });

  it("v0.2 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v0.2.jsonl"));
    expect([...state.positions.values()].map((p) => [p.name, p.progress, p.archived])).toEqual([
      ["Rohbau", 0, false],
      ["Mauerwerk", 60, false],
    ]);
    expect(state.children.get("")).toHaveLength(2);
    expect([...state.contacts.values()]).toMatchObject([{ phone: "0170 1", archived: false }]);
  });

  it("v0.1 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v0.1.jsonl"));
    expect(state.project).toEqual({ name: "Haus Muster", startDate: null, location: null });
    expect(state.files.size).toBe(1);
  });
});
