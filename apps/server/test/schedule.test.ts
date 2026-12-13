import type { PositionDetail, Schedule, TimelineEntry } from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import type { Bauplaner } from "../src/service.ts";
import { openApp, UI } from "./helpers.ts";

const run = (app: Bauplaner, name: string, input: object) => app.execute(name, input, UI);
const plan = (app: Bauplaner) => app.query("terminplan_lesen", {}) as Schedule;
/** „Start..Ende“ je Position. */
const dates = (app: Bauplaner) =>
  Object.fromEntries(plan(app).zeilen.map((r) => [r.name, r.start && `${r.start}..${r.ende}`]));

async function setup(durations: Record<string, number>) {
  const app = await openApp();
  run(app, "einstellungen_aendern", { projektstart: "2027-03-01" });
  for (const [name, dauerTage] of Object.entries(durations))
    run(app, "position_anlegen", { name, dauerTage });
  return app;
}
const after = (app: Bauplaner, position: string, vorgaenger: string, wartetage = 0) =>
  run(app, "abhaengigkeit_setzen", { position, vorgaenger, wartetage });

describe("Terminplan", () => {
  it("verschiebt alle Nachfolger, wenn sich eine Dauer ändert", async () => {
    const app = await setup({ Aushub: 5, Bodenplatte: 3, Mauerwerk: 10, Fenster: 2 });
    after(app, "Bodenplatte", "Aushub");
    after(app, "Mauerwerk", "Bodenplatte", 7);
    after(app, "Fenster", "Mauerwerk");
    expect(dates(app)).toEqual({
      Aushub: "2027-03-01..2027-03-05",
      Bodenplatte: "2027-03-06..2027-03-08",
      Mauerwerk: "2027-03-16..2027-03-25",
      Fenster: "2027-03-26..2027-03-27",
    });
    run(app, "position_aendern", { position: "Aushub", dauerTage: 8 });
    expect(dates(app)).toEqual({
      Aushub: "2027-03-01..2027-03-08",
      Bodenplatte: "2027-03-09..2027-03-11",
      Mauerwerk: "2027-03-19..2027-03-28",
      Fenster: "2027-03-29..2027-03-30",
    });
    expect(plan(app).ende).toBe("2027-03-30");
  });

  it("nimmt den spätesten Vorgänger, beachtet „frühestens am“ und Ist-Termine", async () => {
    const app = await setup({ A: 3, B: 10, C: 2 });
    after(app, "C", "A");
    after(app, "C", "B");
    expect(dates(app).C).toBe("2027-03-11..2027-03-12");
    run(app, "position_aendern", { position: "C", fruehestens: "2027-04-01" });
    expect(dates(app).C).toBe("2027-04-01..2027-04-02");

    run(app, "position_aendern", { position: "B", istStart: "2027-04-05" });
    expect(dates(app).B).toBe("2027-04-05..2027-04-14");
    expect(dates(app).C).toBe("2027-04-15..2027-04-16");
    run(app, "position_aendern", { position: "B", istEnde: "2027-04-07" });
    expect(dates(app).C).toBe("2027-04-08..2027-04-09");
    expect(() => run(app, "position_aendern", { position: "B", istEnde: "2027-04-01" })).toThrow(/Ist-Start/);
    run(app, "position_aendern", { position: "B", istStart: null, istEnde: null });
    expect(dates(app).B).toBe("2027-03-01..2027-03-10");
  });

  it("vererbt Abhängigkeiten an Unterpositionen und umspannt sie", async () => {
    const app = await setup({ Rohbau: 0, Ausbau: 0 });
    run(app, "position_anlegen", { name: "Mauern", uebergeordnet: "Rohbau", dauerTage: 4 });
    run(app, "position_anlegen", { name: "Decke", uebergeordnet: "Rohbau", dauerTage: 6 });
    run(app, "position_anlegen", { name: "Elektro", uebergeordnet: "Ausbau", dauerTage: 2 });
    after(app, "Ausbau", "Rohbau", 1);
    expect(dates(app)).toEqual({
      Rohbau: "2027-03-01..2027-03-06",
      Mauern: "2027-03-01..2027-03-04",
      Decke: "2027-03-01..2027-03-06",
      Ausbau: "2027-03-08..2027-03-09",
      Elektro: "2027-03-08..2027-03-09",
    });
    expect(plan(app).zeilen.map((r) => r.tiefe)).toEqual([0, 1, 1, 0, 1]);
    // Archivierte Vorgänger bremsen nicht.
    run(app, "position_archivieren", { position: "Rohbau" });
    expect(dates(app).Elektro).toBe("2027-03-01..2027-03-02");
  });

  it("lehnt Kreise ab, auch über übergeordnete Positionen und beim Verschieben", async () => {
    const app = await setup({ A: 1, B: 1, C: 1, Gruppe: 0 });
    after(app, "B", "A");
    after(app, "C", "B");
    expect(() => after(app, "A", "C")).toThrow(/Kreis/);
    expect(() => after(app, "A", "A")).toThrow(/sich selbst/);
    run(app, "position_anlegen", { name: "Kind", uebergeordnet: "Gruppe", dauerTage: 1 });
    expect(() => after(app, "Kind", "Gruppe")).toThrow(/übergeordneten/);
    // C wartet auf B; unter A gehängt, müsste B auf sich selbst warten.
    expect(() => run(app, "position_verschieben", { position: "C", uebergeordnet: "A" })).toThrow(/Kreis/);
    expect(plan(app).zeilen.every((r) => !r.zyklus)).toBe(true);
  });

  it("markiert Kreise, die durch Wiederherstellen entstehen, statt abzustürzen", async () => {
    const app = await setup({ X: 1, P: 1 });
    run(app, "position_anlegen", { name: "Kind", uebergeordnet: "P", dauerTage: 1 });
    after(app, "Kind", "X");
    run(app, "position_archivieren", { position: "Kind" });
    after(app, "X", "P");
    run(app, "position_wiederherstellen", { position: "Kind" });
    expect(plan(app).zeilen.map((r) => r.zyklus)).toEqual([true, true, true]);
    run(app, "abhaengigkeit_entfernen", { position: "X", vorgaenger: "P" });
    expect(plan(app).zeilen.some((r) => r.zyklus)).toBe(false);
  });

  it("ändert Wartezeiten, entfernt Abhängigkeiten und zeigt beides in der Zeitachse", async () => {
    const app = await setup({ Estrich: 2, Parkett: 3 });
    after(app, "Parkett", "Estrich", 21);
    expect(after(app, "Parkett", "Estrich", 21).geaendert).toBe(false);
    after(app, "Parkett", "Estrich", 28);
    const detail = app.query("position_lesen", { position: "Parkett" }) as PositionDetail;
    expect(detail.vorgaenger).toMatchObject([{ pfad: "Estrich", wartetage: 28 }]);
    expect(detail.termin).toMatchObject({ start: "2027-03-31" });
    run(app, "abhaengigkeit_entfernen", { position: "Parkett", vorgaenger: "Estrich" });
    expect(dates(app).Parkett).toBe("2027-03-01..2027-03-03");
    const entries = app.query("zeitachse_lesen", { bereich: "termine" }) as TimelineEntry[];
    expect(entries.map((e) => e.text)).toEqual([
      "Abhängigkeit von „Parkett“ zu „Estrich“ entfernt",
      "„Parkett“ beginnt nach „Estrich“ (28 Tage Wartezeit)",
      "„Parkett“ beginnt nach „Estrich“ (21 Tage Wartezeit)",
    ]);
  });

  it("plant ohne Projektstart nichts", async () => {
    const app = await openApp();
    run(app, "position_anlegen", { name: "A", dauerTage: 3 });
    expect(plan(app)).toMatchObject({ projektstart: null, ende: null });
    expect(dates(app)).toEqual({ A: null });
  });
});
