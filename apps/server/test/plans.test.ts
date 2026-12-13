import { Readable } from "node:stream";
import type { DaySummary, DiaryDay, DocumentDetail } from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import { addText, openApp, UI } from "./helpers.ts";

describe("Pläne", () => {
  it("zeigt jede Fassung an ihrem Tag im Tagebuch", async () => {
    const app = await openApp();
    const pdf = (content: string) =>
      app.addFile(
        {
          stream: Readable.from([Buffer.from(`%PDF-1.4 ${content}`)]),
          name: "kueche.pdf",
          mimeType: "application/pdf",
        },
        UI,
      );
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const first = await pdf("eins");
    const second = await pdf("zwei");
    const text = await addText(app, "kein Plan");
    expect(() => run("dokument_erfassen", { datei: text.hash, plan: true })).toThrow("PDF oder ein Bild");

    const id = run("dokument_erfassen", { datei: first.hash, datum: "2027-05-10", plan: true }).id!;
    const change = { dokument: id, datei: second.hash, aenderung: "Spüle versetzt", datum: "2027-05-28" };
    expect(() => run("dokument_neue_fassung", { ...change, datei: first.hash })).toThrow("aktuelle");
    run("dokument_neue_fassung", change);

    const detail = app.query("dokument_lesen", { dokument: id }) as DocumentDetail;
    expect(detail.datei.hash).toBe(second.hash);
    // Die frühere Fassung bleibt abrufbar.
    expect(detail.fassungen.map((f) => f.datei.hash)).toEqual([first.hash, second.hash]);
    const day = app.query("tagebuch_lesen", { datum: "2027-05-28" }) as DiaryDay;
    expect(day.plaene).toEqual([{ dokumentId: id, titel: "kueche", nummer: 2, aenderung: "Spüle versetzt" }]);
    const days = app.query("tagebuch_liste", {}) as DaySummary[];
    expect(days.map((d) => d.datum)).toEqual(["2027-05-28", "2027-05-10"]);
  });
});
