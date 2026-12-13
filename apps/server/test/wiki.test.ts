import type { Graph, PositionDetail, WikiDetail, WikiNode } from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import { openApp, UI } from "./helpers.ts";

describe("Wissensdatenbank", () => {
  it("führt Seiten als Baum, durchsuchbar und in beide Richtungen verknüpft", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const tree = (input: object = {}) => app.query("wissen_baum", input) as WikiNode[];
    const position = run("position_anlegen", { name: "Technik" }).id!;
    const heizung = run("wissen_anlegen", { titel: "Heizung" }).id!;
    const pumpe = run("wissen_anlegen", {
      titel: "Wärmepumpe",
      uebergeordnet: "Heizung",
      text: `Aufstellung bei [Technik](pos:${position}), siehe [Überblick](wiki:${heizung}).`,
    }).id!;
    run("wissen_anlegen", { titel: "Garten" });

    expect(() => run("wissen_verschieben", { eintrag: heizung, uebergeordnet: pumpe })).toThrow(
      "sich selbst",
    );
    // Die Suche behält die übergeordnete Seite, damit der Treffer im Baum bleibt.
    expect(tree({ suche: "aufstellung" })).toMatchObject([{ titel: "Heizung", kinder: [{ id: pumpe }] }]);

    const overview = app.query("wissen_lesen", { eintrag: heizung }) as WikiDetail;
    expect(overview.wissen).toEqual([{ id: pumpe, titel: "Wärmepumpe" }]);
    expect((app.query("position_lesen", { position }) as PositionDetail).wissen).toEqual([
      { id: pumpe, titel: "Wärmepumpe" },
    ]);
    const edges = (app.query("graph_lesen", {}) as Graph).kanten;
    expect(edges).toContainEqual([`wissen:${heizung}`, `wissen:${pumpe}`]);
    expect(edges).toContainEqual([`wissen:${pumpe}`, `position:${position}`]);

    // Eine archivierte Seite nimmt ihre Unterseiten mit.
    run("wissen_archivieren", { eintrag: heizung });
    expect(tree().map((n) => n.titel)).toEqual(["Garten"]);
    expect((app.query("position_lesen", { position }) as PositionDetail).wissen).toEqual([]);
  });
});
