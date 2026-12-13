import type { DaySummary, DiaryDay, TaskDetail } from "@bauplaner/core";
import { berlinDate } from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import { openApp, UI } from "./helpers.ts";

const shift = (days: number) =>
  new Date(Date.parse(berlinDate()) + days * 86_400_000).toISOString().slice(0, 10);

describe("Aufgaben", () => {
  it("stehen am Zieltermin im Tagebuch, wandern mit und bleiben beim Tag der Erledigung", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const day = (datum: string) =>
      (app.query("tagebuch_lesen", { datum }) as DiaryDay).aufgaben.map((t) => [t.titel, t.status]);
    const listed = () =>
      (app.query("tagebuch_liste", {}) as DaySummary[]).map((d) => [d.datum, d.aufgaben.length]);
    const today = berlinDate();

    run("aufgabe_anlegen", { titel: "Überfällig", termin: shift(-3) });
    run("aufgabe_anlegen", { titel: "Später", termin: shift(5) });
    run("aufgabe_anlegen", { titel: "Irgendwann" });

    // Die überfällige Aufgabe steht heute, nicht mehr beim Zieltermin.
    expect(day(today)).toEqual([["Überfällig", "offen"]]);
    expect(day(shift(-3))).toEqual([]);
    expect(day(shift(5))).toEqual([["Später", "geplant"]]);
    // Künftige Tage erscheinen erst in der Liste, wenn die Aufgabe fällig ist.
    expect(listed()).toEqual([[today, 1]]);

    run("aufgabe_erledigen", { aufgabe: "Überfällig", datum: shift(-1) });
    run("aufgabe_erledigen", { aufgabe: "Irgendwann" });
    expect(day(today)).toEqual([["Irgendwann", "erledigt"]]);
    expect(day(shift(-1))).toEqual([["Überfällig", "erledigt"]]);

    run("aufgabe_oeffnen", { aufgabe: "Überfällig" });
    expect(day(shift(-1))).toEqual([]);
    expect(day(today)).toEqual([
      ["Überfällig", "offen"],
      ["Irgendwann", "erledigt"],
    ]);

    run("aufgabe_archivieren", { aufgabe: "Überfällig" });
    expect(day(today)).toEqual([["Irgendwann", "erledigt"]]);
  });

  it("lassen sich referenzieren", async () => {
    const app = await openApp();
    const { id } = app.execute("aufgabe_anlegen", { titel: "Bankunterlagen" }, UI);
    app.execute(
      "tagebuch_schreiben",
      { datum: "2027-05-01", text: `Siehe [Bankunterlagen](aufgabe:${id})` },
      UI,
    );
    const detail = app.query("aufgabe_lesen", { aufgabe: id }) as TaskDetail;
    expect(detail.erwaehnungen.map((hit) => hit.datum)).toEqual(["2027-05-01"]);
  });
});
