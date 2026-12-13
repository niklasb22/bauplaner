import { describe, expect, it } from "vitest";
import { addText, openApp, UI } from "./helpers.ts";

describe("Statistik", () => {
  it("zählt die Einträge und misst den Speicher je Bestandteil", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    run("position_anlegen", { name: "Rohbau" });
    run("position_anlegen", { name: "Keller", uebergeordnet: "Rohbau" });
    run("position_anlegen", { name: "Dach" });
    run("position_archivieren", { position: "Rohbau" });
    const { hash } = await addText(app, "x".repeat(100));
    run("dokument_erfassen", { datei: hash });

    const { eintraege, speicher, aenderungen } = await app.statistics();
    const entries = (bereich: string) => eintraege.find((e) => e.bereich === bereich);
    // Mit der Position ist auch die Unterposition archiviert.
    expect(entries("Positionen")).toMatchObject({ anzahl: 1, archiviert: 2 });
    expect(entries("Dokumente und Pläne")).toMatchObject({ anzahl: 1, archiviert: 0 });
    expect(aenderungen).toBeGreaterThan(4);
    const usage = (komponente: string) => speicher.find((s) => s.komponente === komponente);
    expect(usage("Weitere Dateien")).toMatchObject({ dateien: 1, bytes: 100 });
    expect(usage("Bilder")).toMatchObject({ dateien: 0, bytes: 0 });
    expect(usage("Datenbank (Änderungsprotokoll)")!.bytes).toBeGreaterThan(0);
  });
});
