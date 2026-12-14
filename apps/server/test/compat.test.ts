// Eingefrorene Protokolle aus früheren Versionen müssen für immer lesbar bleiben.
// Bestehende Dateien in fixtures/event-logs niemals ändern, nur neue hinzufügen.
import fs from "node:fs";
import path from "node:path";
import { costTree, eventDefinitions, replay, type StoredEvent, schedule } from "@bauplaner/core";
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

  it("v1.5 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v1.5.jsonl"));
    const [task] = [...state.tasks.values()];
    const windows = [...state.positions.values()].find((p) => p.name === "Fenster")!;
    // Die Aufgabe wurde von „Dach“ nach „Fenster“ verschoben und der Kontakt entfernt.
    expect(task).toMatchObject({ title: "Aufmaß Dach", positionId: windows.id, contactId: null });
  });

  it("ältere Aufgaben haben weder Position noch Kontakt", () => {
    const tasks = logs.flatMap((f) => [...replay(read(f)).tasks.values()]);
    expect(tasks.length).toBeGreaterThan(0);
    for (const task of tasks.filter((t) => t.title !== "Aufmaß Dach")) {
      expect(task).toMatchObject({ positionId: null, contactId: null });
    }
  });

  it("v1.4 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v1.4.jsonl"));
    const [chat] = [...state.documents.values()];
    const [contact] = [...state.contacts.values()];
    // Der Chat wurde von Hand einem Kontakt zugeordnet.
    expect(chat).toMatchObject({ title: "WhatsApp: Max", contactIds: [contact!.id] });
  });

  it("v1.3 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v1.3.jsonl"));
    const [chat] = [...state.documents.values()];
    expect(chat).toMatchObject({ title: "WhatsApp: Eva Holzer", date: "2026-12-05" });
    // Der neuere Export ist die aktuelle Fassung, der ältere bleibt.
    expect(chat!.versions.map((v) => [v.date, v.note])).toEqual([
      ["2026-12-05", ""],
      ["2026-12-12", "Neuer Export"],
    ]);
    const current = state.chats.get(chat!.fileHash)!;
    expect(current.title).toBe("Eva Holzer");
    expect(current.messages).toHaveLength(9);
    expect(current.messages.at(-1)).toMatchObject({ date: "2026-12-12", time: "09:15", me: true });
    expect(state.chats.get(chat!.versions[0]!.fileHash)!.messages).toHaveLength(8);
  });

  it("v1.2 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v1.2.jsonl"));
    const name = (hash: string) => state.files.get(hash)?.name;
    const [plan] = [...state.documents.values()];
    // Ein alter Stand wurde nachgereicht und die Reihenfolge danach von Hand geändert.
    expect(plan!.versions.map((v) => [name(v.fileHash), v.date])).toEqual([
      ["entwurf.pdf", "2027-04-02"],
      ["kueche-2.pdf", "2027-06-01"],
      ["kueche.pdf", "2027-05-10"],
    ]);
    expect(name(plan!.fileHash)).toBe("kueche.pdf");
    const [offer] = [...state.offers.values()];
    expect(offer!.versions.map((v) => [name(v.fileHash), v.amountCents, v.note])).toEqual([
      ["angebot-alt.pdf", 2_500_000, ""],
      ["angebot-2.pdf", 1_850_000, "Rabatt"],
      ["angebot.pdf", 1_900_000, ""],
    ]);
    expect(offer).toMatchObject({ date: "2027-03-01", amountCents: 1_900_000 });
    expect(name(offer!.fileHash)).toBe("angebot.pdf");
  });

  it("v1.1 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v1.1.jsonl"));
    const contacts = [...state.contacts.values()];
    expect(contacts.map((c) => c.name)).toEqual(["Muster Bau", "Zimmerei Holz"]);
    const [muster, holz] = contacts;
    expect(muster).toMatchObject({
      contactPerson: "Frau Beispiel",
      phones: ["0170 111", "030 222 (Büro)", "030 333 (Fax)"],
      emails: ["info@musterbau.example", "buero@musterbau.example"],
      note: "Rohbau",
    });
    // Alle Verweise auf den aufgelösten Kontakt zeigen jetzt auf den bleibenden.
    expect([...state.positions.values()].map((p) => p.contactId)).toEqual([muster!.id]);
    expect([...state.invoices.values()].map((i) => i.contactId)).toEqual([muster!.id]);
    expect([...state.notes.values()][0]!.participantIds).toEqual([muster!.id, holz!.id]);
    expect(Object.values(state.diary.get("2027-06-01")!.fields)).toEqual([[muster!.id]]);
  });

  it("v0.11 ergibt den erwarteten Zustand", () => {
    const contacts = [...replay(read("v0.11.jsonl")).contacts.values()];
    expect(contacts.map((c) => [c.name, c.client, c.emails])).toEqual([
      ["Familie Muster", true, ["familie@muster.example"]],
      ["Zimmerei Holz", false, ["info@holz.example"]],
    ]);
  });

  it("v0.10 ergibt den erwarteten Zustand", () => {
    const tasks = [...replay(read("v0.10.jsonl")).tasks.values()];
    expect(tasks.map((t) => [t.title, t.dueDate, t.doneDate, t.archived])).toEqual([
      ["Daten an die Bank", "2027-08-10", "2027-08-12", false],
      ["Gerüst abbestellen", null, null, true],
    ]);
  });

  it("v0.9 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v0.9.jsonl"));
    const titles = (parent: string) =>
      (state.pageChildren.get(parent) ?? []).map((id) => state.pages.get(id)!.title);
    expect(titles("")).toEqual(["Strom", "Heizung"]);
    const heizung = [...state.pages.values()].find((p) => p.title === "Heizung")!;
    expect(titles(heizung.id)).toEqual(["Wärmepumpe"]);
  });

  it("v0.8 ergibt den erwarteten Zustand", () => {
    const [plan] = [...replay(read("v0.8.jsonl")).documents.values()];
    expect(plan).toMatchObject({ title: "Küchenplan", plan: true });
    expect(plan!.versions.map((v) => [v.date, v.note])).toEqual([
      ["2027-05-10", ""],
      ["2027-05-28", "Spüle ans Fenster"],
    ]);
    expect(plan!.fileHash).toBe(plan!.versions[1]!.fileHash);
  });

  it("v0.7 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v0.7.jsonl"));
    expect([...state.mails.values()]).toMatchObject([
      { subject: "Angebot Kueche", sentAt: "2027-04-26T07:15:00.000Z" },
    ]);
    expect([...state.documents.values()]).toMatchObject([{ title: "Angebot Kueche", date: "2027-04-26" }]);
  });

  it("v0.6 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v0.6.jsonl"));
    expect([...state.documents.values()]).toMatchObject([
      { title: "Baugenehmigung", date: "2027-03-30", description: "Vom Amt", archived: false },
    ]);
  });

  it("v0.5 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v0.5.jsonl"));
    const [costs] = [...costTree(state).positions.values()];
    // Fortschritt 0 %: Rechnung 6.000 € plus volle Schätzung 10.000 €.
    expect(costs).toMatchObject({ estimate: 1_000_000, forecast: 1_600_000, warning: true });
    expect([...state.invoices.values()]).toMatchObject([{ status: "bezahlt", archived: false }]);
    expect([...state.offers.values()]).toMatchObject([{ amountCents: 1_100_000, archived: false }]);
  });

  it("v0.4 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v0.4.jsonl"));
    const plans = schedule(state);
    const byName = new Map([...state.positions.values()].map((p) => [p.name, p]));
    expect(plans.get(byName.get("Estrich")!.id)).toMatchObject({ start: "2027-03-03", end: "2027-03-09" });
    // 21 Tage Wartezeit nach dem Ist-Ende.
    expect(plans.get(byName.get("Parkett")!.id)).toMatchObject({ start: "2027-03-31", end: "2027-04-09" });
    expect(byName.get("Maler")!.predecessors).toEqual([]);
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
    expect([...state.contacts.values()]).toMatchObject([{ phones: ["0170 1"], emails: [], archived: false }]);
  });

  it("v0.1 ergibt den erwarteten Zustand", () => {
    const state = replay(read("v0.1.jsonl"));
    expect(state.project).toEqual({ name: "Haus Muster", startDate: null, location: null });
    expect(state.files.size).toBe(1);
  });
});
