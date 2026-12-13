import type { ContactDetail, PositionDetail, PositionNode, TimelineEntry } from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import type { Bauplaner } from "../src/service.ts";
import { closeApp, openApp, UI } from "./helpers.ts";

const run = (app: Bauplaner, name: string, input: object) => app.execute(name, input, UI);
const tree = (app: Bauplaner, input: object = {}) => app.query("positionen_lesen", input) as PositionNode[];
const read = (app: Bauplaner, position: string) =>
  app.query("position_lesen", { position }) as PositionDetail;
const names = (nodes: PositionNode[]) => nodes.map((n) => n.name);
const add = (app: Bauplaner, name: string, extra: object = {}) =>
  run(app, "position_anlegen", { name, ...extra }).id!;

async function house() {
  const app = await openApp();
  add(app, "Rohbau");
  add(app, "Mauerwerk", { uebergeordnet: "Rohbau", dauerTage: 10 });
  add(app, "Beton", { uebergeordnet: "Rohbau", dauerTage: 30 });
  add(app, "Ausbau");
  add(app, "Elektro", { uebergeordnet: "Ausbau" });
  return app;
}

describe("Positionen", () => {
  it("berechnet den Fortschritt nach Dauer gewichtet", async () => {
    const app = await house();
    run(app, "position_aendern", { position: "Mauerwerk", fortschritt: 100 });
    expect(read(app, "Rohbau")).toMatchObject({ fortschritt: 25, dauerTage: 40, berechnet: true });
    // Ohne jede Dauer zählen alle gleich.
    add(app, "Sanitär", { uebergeordnet: "Ausbau" });
    run(app, "position_aendern", { position: "Elektro", fortschritt: 50 });
    expect(read(app, "Ausbau").fortschritt).toBe(25);
  });

  it("lehnt Fortschritt und Dauer bei Positionen mit Unterpositionen ab", async () => {
    const app = await house();
    expect(() => run(app, "position_aendern", { position: "Rohbau", fortschritt: 5 })).toThrow(
      /Unterpositionen/,
    );
    expect(run(app, "position_aendern", { position: "Rohbau", status: "in_arbeit" }).geaendert).toBe(true);
  });

  it("findet Positionen über Pfade und meldet Mehrdeutigkeit", async () => {
    const app = await house();
    add(app, "Decke", { uebergeordnet: "Rohbau" });
    add(app, "Decke", { uebergeordnet: "Ausbau" });
    expect(() => read(app, "Decke")).toThrow(/mehrdeutig.*Rohbau › Decke.*Ausbau › Decke/);
    expect(read(app, "Ausbau > decke").pfad).toBe("Ausbau › Decke");
  });

  it("verschiebt und sortiert, aber nie in sich selbst", async () => {
    const app = await house();
    run(app, "position_verschieben", { position: "Beton", index: 0 });
    expect(names(tree(app)[0]!.kinder)).toEqual(["Beton", "Mauerwerk"]);
    run(app, "position_verschieben", { position: "Beton", uebergeordnet: "Ausbau", index: 1 });
    expect(names(tree(app)[1]!.kinder)).toEqual(["Elektro", "Beton"]);
    run(app, "position_verschieben", { position: "Beton", uebergeordnet: null, index: 0 });
    expect(names(tree(app))).toEqual(["Beton", "Rohbau", "Ausbau"]);
    expect(() =>
      run(app, "position_verschieben", { position: "Rohbau", uebergeordnet: "Mauerwerk" }),
    ).toThrow(/sich selbst/);
    const unchanged = run(app, "position_verschieben", { position: "Ausbau" });
    expect(unchanged.geaendert).toBe(false);
  });

  it("zählt beim Verschieben archivierte Geschwister nicht mit", async () => {
    const app = await house();
    add(app, "Dach", { uebergeordnet: "Rohbau" });
    run(app, "position_archivieren", { position: "Mauerwerk" });
    run(app, "position_verschieben", { position: "Dach", index: 0 });
    expect(names(tree(app)[0]!.kinder)).toEqual(["Dach", "Beton"]);
    run(app, "position_wiederherstellen", { position: "Mauerwerk" });
    expect(names(tree(app)[0]!.kinder)).toEqual(["Mauerwerk", "Dach", "Beton"]);
  });

  it("archiviert samt Unterpositionen und stellt wieder her", async () => {
    const app = await house();
    run(app, "position_archivieren", { position: "Rohbau" });
    expect(names(tree(app))).toEqual(["Ausbau"]);
    expect(() => read(app, "Gibt es nicht")).toThrow(/nicht gefunden/);
    expect(() => run(app, "position_aendern", { position: "Mauerwerk", name: "X" })).toThrow(
      /nicht gefunden/,
    );
    expect(() => run(app, "position_wiederherstellen", { position: "Mauerwerk" })).toThrow(/übergeordnete/);
    expect(tree(app, { mitArchivierten: true })[0]!.kinder[0]).toMatchObject({ archiviert: true });
    run(app, "position_wiederherstellen", { position: "Rohbau" });
    expect(names(tree(app)[0]!.kinder)).toEqual(["Mauerwerk", "Beton"]);
  });

  it("schließt Kontakt und Eigenleistung gegenseitig aus", async () => {
    const app = await house();
    run(app, "kontakt_anlegen", { name: "Müller Bau" });
    expect(() => run(app, "kontakt_anlegen", { name: "müller bau" })).toThrow(/schon einen Kontakt/);
    run(app, "position_aendern", { position: "Elektro", eigenleistung: true });
    run(app, "position_aendern", { position: "Elektro", kontakt: "Müller Bau" });
    expect(read(app, "Elektro")).toMatchObject({ eigenleistung: false, kontakt: { name: "Müller Bau" } });
    const contact = app.query("kontakt_lesen", { kontakt: "Müller Bau" }) as ContactDetail;
    expect(contact.positionen.map((p) => p.pfad)).toEqual(["Ausbau › Elektro"]);
  });

  it("zeigt frühere Stände, ohne den aktuellen zu verändern", async () => {
    const app = await house();
    const before = app.query("projekt_uebersicht", {}) as { standSeq: number };
    run(app, "position_aendern", { position: "Mauerwerk", name: "Mauerwerk EG" });
    run(app, "position_archivieren", { position: "Ausbau" });

    const past = tree(app, { standSeq: before.standSeq });
    expect(names(past)).toEqual(["Rohbau", "Ausbau"]);
    expect(names(past[0]!.kinder)).toEqual(["Mauerwerk", "Beton"]);
    expect(names(tree(app))).toEqual(["Rohbau"]);
    expect(tree(app, { standDatum: "2000-01-01" })).toEqual([]);
    expect(names(tree(app, { standDatum: "2999-01-01" }))).toEqual(["Rohbau"]);
  });

  it("beschreibt Änderungen und filtert die Zeitachse nach Position", async () => {
    const app = await house();
    run(app, "position_aendern", { position: "Beton", fortschritt: 40, status: "in_arbeit" });
    run(app, "kontakt_anlegen", { name: "Müller Bau" });
    const entries = app.query("zeitachse_lesen", { position: "Rohbau" }) as TimelineEntry[];
    expect(entries.map((e) => e.text)).toEqual([
      "Position „Beton“: Status von „geplant“ auf „in Arbeit“ geändert, Fortschritt von 0 % auf 40 % geändert",
      "Position „Beton“ unter „Rohbau“ angelegt",
      "Position „Mauerwerk“ unter „Rohbau“ angelegt",
      "Position „Rohbau“ angelegt",
    ]);
    const contacts = app.query("zeitachse_lesen", { bereich: "kontakte" }) as TimelineEntry[];
    expect(contacts).toHaveLength(1);
  });

  it("überlebt einen Neustart unverändert", async () => {
    const app = await house();
    run(app, "position_verschieben", { position: "Beton", index: 0 });
    const before = tree(app);
    const { dataDir } = app;
    closeApp(app);
    expect(tree(await openApp(dataDir))).toEqual(before);
  });
});
