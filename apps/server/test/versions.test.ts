import { Readable } from "node:stream";
import type {
  DocumentDetail,
  OfferDetail,
  OfferInfo,
  PositionCostDetail,
  TimelineEntry,
} from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import type { Bauplaner } from "../src/service.ts";
import { openApp, UI } from "./helpers.ts";

async function setup() {
  const app = await openApp();
  const run = (name: string, input: object) => app.execute(name, input, UI);
  const pdf = (content: string, name = "datei.pdf") =>
    app.addFile(
      { stream: Readable.from([Buffer.from(`%PDF-1.4 ${content}`)]), name, mimeType: "application/pdf" },
      UI,
    );
  return { app, run, pdf };
}

const plan = (app: Bauplaner, id: string) => app.query("dokument_lesen", { dokument: id }) as DocumentDetail;
const offer = (app: Bauplaner, id: string) => app.query("angebot_lesen", { angebot: id }) as OfferDetail;

describe("Fassungen", () => {
  it("sortiert einen nachgereichten alten Stand eines Plans nach Datum ein und lässt ihn verschieben", async () => {
    const { app, run, pdf } = await setup();
    const [may, june, april] = [await pdf("mai"), await pdf("juni"), await pdf("april")];
    const id = run("dokument_erfassen", { datei: may.hash, titel: "Küche", datum: "2027-05-10", plan: true })
      .id!;
    run("dokument_neue_fassung", { dokument: id, datei: june.hash, aenderung: "Spüle", datum: "2027-06-01" });

    // Der alte Stand vom April kommt an den Anfang, die aktuelle Fassung bleibt die vom Juni.
    run("dokument_neue_fassung", {
      dokument: id,
      datei: april.hash,
      aenderung: "Entwurf",
      datum: "2027-04-02",
    });
    let detail = plan(app, id);
    expect(detail.fassungen.map((f) => f.datum)).toEqual(["2027-04-02", "2027-05-10", "2027-06-01"]);
    expect(detail.datei.hash).toBe(june.hash);

    // Dieselbe Datei gibt es nur einmal.
    expect(() =>
      run("dokument_neue_fassung", { dokument: id, datei: april.hash, aenderung: "x", datum: "2027-07-01" }),
    ).toThrow("schon Fassung 1");

    // Verschoben wird die Reihenfolge; die letzte ist die aktuelle.
    run("dokument_fassung_verschieben", { dokument: id, fassung: 2, nach: 3 });
    detail = plan(app, id);
    expect(detail.fassungen.map((f) => f.datei.hash)).toEqual([april.hash, june.hash, may.hash]);
    expect(detail.datei.hash).toBe(may.hash);
    expect(() => run("dokument_fassung_verschieben", { dokument: id, fassung: 4, nach: 1 })).toThrow(
      "nur 3 Fassungen",
    );
    expect(run("dokument_fassung_verschieben", { dokument: id, fassung: 2, nach: 2 }).geaendert).toBe(false);
  });

  it("führt Angebote mit Fassungen; die aktuelle zählt mit ihrem Betrag", async () => {
    const { app, run, pdf } = await setup();
    run("kontakt_anlegen", { name: "Holz GmbH" });
    run("position_anlegen", { name: "Dach" });
    const [first, second, old] = [await pdf("a1"), await pdf("a2"), await pdf("a0")];
    const id = run("angebot_erfassen", {
      position: "Dach",
      kontakt: "Holz GmbH",
      datum: "2027-03-01",
      betrag: 20_000,
      datei: first.hash,
      notiz: "inkl. Dämmung",
    }).id!;
    run("angebot_neue_fassung", {
      angebot: id,
      datei: second.hash,
      betrag: 18_500,
      aenderung: "Rabatt",
      datum: "2027-03-15",
    });
    let detail = offer(app, id);
    expect(detail).toMatchObject({ betrag: 18_500, datum: "2027-03-15", notiz: "inkl. Dämmung" });
    expect(detail.datei.hash).toBe(second.hash);

    // Ein älterer Stand ändert das aktuelle Angebot nicht.
    run("angebot_neue_fassung", { angebot: id, datei: old.hash, betrag: 25_000, datum: "2027-02-10" });
    detail = offer(app, id);
    expect(detail.fassungen.map((f) => [f.nummer, f.datum, f.betrag])).toEqual([
      [1, "2027-02-10", 25_000],
      [2, "2027-03-01", 20_000],
      [3, "2027-03-15", 18_500],
    ]);
    expect(detail.betrag).toBe(18_500);

    // Geänderte Angaben betreffen die aktuelle Fassung.
    run("angebot_aendern", { angebot: id, betrag: 18_000 });
    expect(offer(app, id).fassungen.at(-1)).toMatchObject({ betrag: 18_000, aenderung: "Rabatt" });

    // Nach dem Verschieben gilt die nun letzte Fassung, auch in den Kosten der Position.
    run("angebot_fassung_verschieben", { angebot: id, fassung: 3, nach: 2 });
    expect(offer(app, id)).toMatchObject({ betrag: 20_000, datum: "2027-03-01" });
    const costs = app.query("position_kosten", { position: "Dach" }) as PositionCostDetail;
    expect(costs.angebote.map((o) => o.betrag)).toEqual([20_000]);
    expect((app.query("angebote_lesen", {}) as OfferInfo[]).map((o) => o.fassungen.length)).toEqual([3]);

    expect(() =>
      run("angebot_neue_fassung", { angebot: id, datei: first.hash, betrag: 1, datum: "2027-04-01" }),
    ).toThrow("aktuelle Fassung");

    const timeline = app.query("zeitachse_lesen", {}) as TimelineEntry[];
    expect(timeline.map((e) => e.text)).toContain(
      "Fassung 3 vom Angebot von „Holz GmbH“ an Stelle 2 verschoben",
    );
  });

  it("nennt beim Hochladen auch Angebote mit genau diesem Inhalt", async () => {
    const { run, pdf } = await setup();
    run("kontakt_anlegen", { name: "Holz GmbH" });
    run("position_anlegen", { name: "Dach" });
    const file = await pdf("angebot", "angebot.pdf");
    const id = run("angebot_erfassen", {
      position: "Dach",
      kontakt: "Holz GmbH",
      datum: "2027-03-01",
      betrag: 20_000,
      datei: file.hash,
    }).id!;
    expect((await pdf("angebot", "scan.pdf")).dokumente).toEqual([
      {
        art: "angebot",
        id,
        titel: "Angebot Holz GmbH für Dach",
        datum: "2027-03-01",
        plan: false,
        fruehereFassung: null,
      },
    ]);
  });
});
