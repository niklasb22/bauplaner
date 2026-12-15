import type {
  ContactDetail,
  DaySummary,
  DiaryDay,
  Graph,
  PositionDetail,
  TaskDetail,
  TaskInfo,
} from "@bauplaner/core";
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

  it("gehören zu einer Position und einem Kontakt und stehen dort", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const roof = run("position_anlegen", { name: "Dach" }).id!;
    const firm = run("kontakt_anlegen", { name: "Zimmerei Nord" }).id!;
    const twin = run("kontakt_anlegen", { name: "Zimmerei Nord Zwei" }).id!;

    const id = run("aufgabe_anlegen", { titel: "Aufmaß Dach", position: "Dach", kontakt: twin }).id!;
    run("aufgabe_anlegen", { titel: "Ohne alles" });
    const info = (app.query("aufgaben_lesen", {}) as TaskInfo[]).find((t) => t.id === id)!;
    expect(info).toMatchObject({
      position: { id: roof, pfad: "Dach" },
      kontakt: { id: twin, name: "Zimmerei Nord Zwei" },
    });
    const titles = (tasks: TaskInfo[]) => tasks.map((t) => t.titel);
    expect(titles((app.query("position_lesen", { position: roof }) as PositionDetail).aufgaben)).toEqual([
      "Aufmaß Dach",
    ]);
    const graph = app.query("graph_lesen", {}) as Graph;
    expect(graph.kanten).toContainEqual([`aufgabe:${id}`, `position:${roof}`]);

    // Beim Zusammenführen geht die Aufgabe auf den verbleibenden Kontakt über.
    run("kontakte_zusammenfuehren", { kontakt: firm, aufloesen: twin });
    const contact = app.query("kontakt_lesen", { kontakt: firm }) as ContactDetail;
    expect(titles(contact.aufgaben)).toEqual(["Aufmaß Dach"]);

    // null entfernt beides wieder.
    run("aufgabe_aendern", { aufgabe: id, position: null, kontakt: null });
    expect(app.query("aufgabe_lesen", { aufgabe: id })).toMatchObject({ position: null, kontakt: null });
    expect((app.query("position_lesen", { position: roof }) as PositionDetail).aufgaben).toEqual([]);
    expect(() => run("aufgabe_aendern", { aufgabe: id, position: "Keller" })).toThrow("nicht gefunden");
  });

  it("lassen sich nachträglich an einem anderen Tag abhaken", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const day = (datum: string) =>
      (app.query("tagebuch_lesen", { datum }) as DiaryDay).aufgaben.map((t) => t.titel);
    const read = () => app.query("aufgabe_lesen", { aufgabe: id }) as TaskDetail;
    const id = run("aufgabe_anlegen", { titel: "Bauantrag abgeben" }).id!;

    run("aufgabe_erledigen", { aufgabe: id });
    expect(read().erledigtAm).toBe(berlinDate());

    // Der Tag der Erledigung lässt sich zusammen mit anderen Feldern ändern.
    run("aufgabe_aendern", {
      aufgabe: id,
      titel: "Bauantrag eingereicht",
      erledigtAm: shift(-10),
      erwarteteVersion: 2,
    });
    expect(read()).toMatchObject({ titel: "Bauantrag eingereicht", erledigtAm: shift(-10), version: 4 });
    expect(day(shift(-10))).toEqual(["Bauantrag eingereicht"]);
    expect(day(berlinDate())).toEqual([]);
    // Derselbe Tag ändert nichts, ein Tag in der Zukunft geht nicht.
    expect(run("aufgabe_aendern", { aufgabe: id, erledigtAm: shift(-10) }).geaendert).toBe(false);
    expect(() => run("aufgabe_aendern", { aufgabe: id, erledigtAm: shift(1) })).toThrow("Zukunft");
    expect(() => run("aufgabe_erledigen", { aufgabe: id, datum: shift(1) })).toThrow("Zukunft");

    run("aufgabe_aendern", { aufgabe: id, erledigtAm: null });
    expect(read().erledigtAm).toBeNull();
  });
});
