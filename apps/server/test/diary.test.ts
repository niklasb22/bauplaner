import fsp from "node:fs/promises";
import { Readable } from "node:stream";
import {
  berlinDate,
  type DaySummary,
  type DiaryDay,
  type DiaryHit,
  type PositionDetail,
  type TimelineEntry,
} from "@bauplaner/core";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { saveImage, thumbnail } from "../src/images.ts";
import type { Bauplaner } from "../src/service.ts";
import { WeatherService } from "../src/weather.ts";
import { fakeWeather, openApp, UI } from "./helpers.ts";

const run = (app: Bauplaner, name: string, input: object) => app.execute(name, input, UI);
const day = (app: Bauplaner, datum: string) => app.query("tagebuch_lesen", { datum }) as DiaryDay;
const DATE = "2026-05-04";

describe("Bautagebuch", () => {
  it("legt einen Eintrag je Tag an, hängt an und erkennt Konflikte", async () => {
    const app = await openApp();
    run(app, "tagebuch_schreiben", { datum: DATE, text: "Erster Absatz.", erwarteteVersion: 0 });
    run(app, "tagebuch_schreiben", { datum: DATE, anhaengen: "Zweiter Absatz." });
    expect(day(app, DATE).eintrag).toMatchObject({ text: "Erster Absatz.\n\nZweiter Absatz.", version: 2 });
    expect(() => run(app, "tagebuch_schreiben", { datum: DATE, text: "x", erwarteteVersion: 1 })).toThrow(
      /Zwischenzeitlich/,
    );
    expect(run(app, "tagebuch_schreiben", { datum: DATE }).geaendert).toBe(false);
  });

  it("prüft Feldwerte und behält sie beim Ausblenden und Umbenennen", async () => {
    const app = await openApp();
    run(app, "kontakt_anlegen", { name: "Müller Bau" });
    run(app, "feld_anlegen", { bezeichnung: "Firmen", typ: "kontakte" });
    run(app, "feld_anlegen", { bezeichnung: "Phase", typ: "auswahl", optionen: ["Aushub", "Decke"] });
    expect(() => run(app, "tagebuch_schreiben", { datum: DATE, felder: { Phase: "Dach" } })).toThrow(
      /erlaubt nur/,
    );
    run(app, "tagebuch_schreiben", { datum: DATE, felder: { firmen: ["müller bau"], Phase: "Decke" } });
    run(app, "feld_aendern", { feld: "Phase", bezeichnung: "Bauphase", ausgeblendet: true });
    expect(day(app, DATE).eintrag?.felder.map((f) => [f.bezeichnung, f.anzeige, f.ausgeblendet])).toEqual([
      ["Firmen", "Müller Bau", false],
      ["Bauphase", "Decke", true],
    ]);
    run(app, "tagebuch_schreiben", { datum: DATE, felder: { Firmen: [] } });
    expect(day(app, DATE).eintrag?.felder).toHaveLength(1);
  });

  it("findet Texte, Feldwerte und Notizen und meldet Verweise auf Positionen", async () => {
    const app = await openApp();
    const position = run(app, "position_anlegen", { name: "Estrich" }).id!;
    run(app, "tagebuch_schreiben", { datum: DATE, text: `Heute [Estrich](pos:${position}) gegossen.` });
    run(app, "notiz_anlegen", { datum: "2026-05-05", titel: "Estrichleger", text: "Trocknet 21 Tage." });

    const hits = app.query("suchen", { text: "estrich" }) as DiaryHit[];
    expect(hits.map((h) => [h.art, h.datum])).toEqual([
      ["notiz", "2026-05-05"],
      ["eintrag", DATE],
    ]);
    expect(app.query("suchen", { text: "estrich gegossen" })).toHaveLength(1);
    const detail = app.query("position_lesen", { position: "Estrich" }) as PositionDetail;
    expect(detail.erwaehnungen).toMatchObject([{ datum: DATE, auszug: "Heute Estrich gegossen." }]);

    const list = app.query("tagebuch_liste", {}) as DaySummary[];
    expect(list.map((d) => [d.datum, d.hatEintrag, d.notizen])).toEqual([
      ["2026-05-05", false, ["Estrichleger"]],
      [DATE, true, []],
    ]);
    run(app, "tagebuch_archivieren", { datum: DATE });
    expect(app.query("tagebuch_liste", {})).toHaveLength(1);
    expect(() => run(app, "tagebuch_schreiben", { datum: DATE, text: "neu" })).toThrow(/archiviert/);
  });
});

describe("Wetter", () => {
  async function setup() {
    const app = await openApp();
    const fake = fakeWeather();
    const weather = new WeatherService(app, fake.provider);
    run(app, "einstellungen_aendern", { ort: { name: "Testort", breite: 52, laenge: 13 } });
    return { app, fake, weather };
  }

  it("lädt das Wetter vergangener Tage einmal und kennzeichnet den heutigen als vorläufig", async () => {
    const { app, fake, weather } = await setup();
    const today = berlinDate();
    run(app, "tagebuch_schreiben", { datum: DATE, text: "a" });
    run(app, "tagebuch_schreiben", { datum: today, text: "b" });
    run(app, "tagebuch_schreiben", { datum: "2999-01-01", text: "Zukunft" });
    await weather.updateMissing();
    await weather.updateMissing();

    expect(fake.calls.sort()).toEqual([DATE, today].sort());
    expect(day(app, DATE).wetter).toMatchObject({ condition: "Regen", provisional: false });
    expect(day(app, today).wetter).toMatchObject({ provisional: true });
    expect(app.weatherDue()).toEqual([]);
    // Ab dem Folgetag ist der vorläufige Wert fällig.
    expect(app.weatherDue("2999-12-31").map((d) => d.date)).toContain(today);
    const system = app.query("zeitachse_lesen", { quelle: "system" }) as TimelineEntry[];
    expect(system).toHaveLength(2);
  });

  it("speichert Einträge auch ohne Wetterdienst und überschreibt Korrekturen nie von selbst", async () => {
    const { app, fake, weather } = await setup();
    fake.fail = true;
    run(app, "tagebuch_schreiben", { datum: DATE, text: "a" });
    await weather.updateMissing();
    expect(day(app, DATE).eintrag?.text).toBe("a");
    expect(day(app, DATE).wetter).toBeNull();

    run(app, "wetter_korrigieren", { datum: DATE, wetterlage: "Sonne", tMax: 25 });
    fake.fail = false;
    await new WeatherService(app, fake.provider).updateMissing();
    expect(day(app, DATE).wetter).toMatchObject({ condition: "Sonne", manual: true });

    await weather.fetchNow(DATE, UI);
    expect(day(app, DATE).wetter).toMatchObject({ condition: "Regen", manual: false });
  });

  it("lädt nach dem Anlegen eines Eintrags von selbst nach", async () => {
    const { app, weather } = await setup();
    weather.watch();
    run(app, "tagebuch_schreiben", { datum: DATE, text: "a" });
    await weather.updateMissing();
    expect(day(app, DATE).wetter).not.toBeNull();
  });
});

describe("Bilder", () => {
  const picture = (width: number) =>
    sharp({ create: { width, height: width / 2, channels: 3, background: "#336699" } })
      .png()
      .toBuffer();
  const upload = async (app: Bauplaner, data: Buffer, mode: "original" | "verkleinert") =>
    saveImage(app, { source: Readable.from([data]), name: "foto.png" }, mode, UI);

  it("speichert im Original oder verkleinert und erzeugt Vorschaubilder", async () => {
    const app = await openApp();
    const data = await picture(4000);
    const original = await upload(app, data, "original");
    expect(original).toMatchObject({ mimeType: "image/png", size: data.length, name: "foto.png" });
    expect(await fsp.readFile(app.getFile(original.hash).path)).toEqual(data);

    const small = await upload(app, data, "verkleinert");
    expect(small).toMatchObject({ mimeType: "image/jpeg", name: "foto.jpg" });
    expect((await sharp(app.getFile(small.hash).path).metadata()).width).toBe(2560);

    const preview = await thumbnail(app, original.hash, 400);
    expect((await sharp(await fsp.readFile(preview!)).metadata()).width).toBe(400);
  });

  it("lehnt Dateien ab, die keine Bilder sind", async () => {
    const app = await openApp();
    await expect(upload(app, Buffer.from("<svg/>kein Bild"), "verkleinert")).rejects.toThrow(/Bild/);
    expect(app.query("projekt_uebersicht", {})).toMatchObject({ anzahlDateien: 0 });
  });
});
