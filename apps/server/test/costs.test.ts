import { Readable } from "node:stream";
import {
  type ContactDetail,
  type CostDashboard,
  type DiaryDay,
  type InvoiceInfo,
  type PositionCostDetail,
  splitByPercent,
  type TaskInfo,
  type TimelineEntry,
} from "@bauplaner/core";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { extractPdfText } from "../src/pdfText.ts";
import type { Bauplaner } from "../src/service.ts";
import { openApp, UI } from "./helpers.ts";

const run = (app: Bauplaner, name: string, input: object) => app.execute(name, input, UI);
const dashboard = (app: Bauplaner) => app.query("kosten_dashboard", {}) as CostDashboard;
const costs = (app: Bauplaner, position: string) =>
  app.query("position_kosten", { position }) as PositionCostDetail;
const invoices = (app: Bauplaner, filter = {}) => app.query("rechnungen_lesen", filter) as InvoiceInfo[];

async function pdf(app: Bauplaner, text: string) {
  const document = await PDFDocument.create();
  const page = document.addPage();
  page.drawText(text, { x: 50, y: 700, size: 12, font: await document.embedFont(StandardFonts.Helvetica) });
  const data = Buffer.from(await document.save());
  const stream = Readable.from([data]);
  return app.addFile({ stream, name: "rechnung.pdf", mimeType: "application/pdf" }, UI);
}

async function setup() {
  const app = await openApp();
  run(app, "kontakt_anlegen", { name: "Müller Bau" });
  run(app, "position_anlegen", { name: "Rohbau" });
  run(app, "position_anlegen", { name: "Mauerwerk", uebergeordnet: "Rohbau", dauerTage: 10 });
  run(app, "position_anlegen", { name: "Decke", uebergeordnet: "Rohbau", dauerTage: 30 });
  const file = await pdf(app, "Rechnung R-1 über 6000 Euro");
  const invoice = (input: object) =>
    run(app, "rechnung_erfassen", { kontakt: "Müller Bau", datei: file.hash, ...input });
  return { app, file, invoice };
}

describe("Kosten", () => {
  it("verknüpft eine Zahlung mit genau einer Aufgabe und dem tatsächlichen Bezahltag", async () => {
    const { app, file } = await setup();
    const tasks = () => app.query("aufgaben_lesen", {}) as TaskInfo[];
    const day = (datum: string) => (app.query("tagebuch_lesen", { datum }) as DiaryDay).aufgaben;
    const rechnung = run(app, "rechnung_erfassen", {
      kontakt: "Müller Bau",
      status: "erwartet",
      betrag: 123,
      nummer: "X-42",
    }).id!;
    expect(tasks()).toEqual([]);
    run(app, "rechnung_aendern", {
      rechnung,
      status: "offen",
      datei: file.hash,
      faellig: "2025-01-15",
      aufteilung: [{ position: "Mauerwerk" }],
    });
    const task = tasks()[0]!;
    const aufgabe = task.id;
    expect(task).toMatchObject({
      rechnungId: rechnung,
      termin: "2025-01-15",
      erledigtAm: null,
      kontakt: { name: "Müller Bau" },
    });
    expect(task.titel).toContain("Rechnung bezahlen");
    run(app, "rechnung_aendern", { rechnung, faellig: "2025-01-20", betrag: 125 });
    expect(tasks()).toMatchObject([{ id: aufgabe, termin: "2025-01-20" }]);
    expect(() => run(app, "aufgabe_erledigen", { aufgabe, erwarteteVersion: task.version })).toThrow(
      /Version/,
    );
    const paid = run(app, "aufgabe_erledigen", {
      aufgabe,
      datum: "2025-01-10",
      erwarteteVersion: tasks()[0]!.version,
    });
    expect(invoices(app)[0]).toMatchObject({ status: "bezahlt", bezahltAm: "2025-01-10" });
    expect(run(app, "aufgabe_erledigen", { aufgabe }).geaendert).toBe(false);
    expect(day("2025-01-10")).toMatchObject([
      {
        id: aufgabe,
        status: "erledigt",
        titel: expect.stringMatching(/Rechnung bezahlt.*Müller Bau.*X-42.*125,00/),
      },
    ]);
    run(app, "aufgabe_aendern", { aufgabe, erledigtAm: "2025-01-11" });
    expect(day("2025-01-10")).toEqual([]);
    expect(invoices(app)[0]!.bezahltAm).toBe("2025-01-11");
    run(app, "aufgabe_oeffnen", { aufgabe });
    expect(invoices(app)[0]).toMatchObject({ status: "offen", bezahltAm: null });
    expect(day("2025-01-11")).toEqual([]);
    run(app, "rechnung_aendern", { rechnung, status: "bezahlt", bezahltAm: "2025-01-13" });
    expect(tasks()).toMatchObject([{ id: aufgabe, erledigtAm: "2025-01-13" }]);
    expect(day("2025-01-13")).toHaveLength(1);
    expect(app.query("aufgaben_lesen", { standSeq: paid.standSeq })).toMatchObject([
      { id: aufgabe, erledigtAm: "2025-01-10" },
    ]);
    expect(() => run(app, "aufgabe_archivieren", { aufgabe })).toThrow(/Rechnung/);
    expect(() => run(app, "aufgabe_aendern", { aufgabe, titel: "Anderer Titel" })).toThrow(/Rechnung/);
    run(app, "rechnung_archivieren", { rechnung });
    expect(tasks()).toEqual([]);
    expect(day("2025-01-13")).toEqual([]);
    run(app, "rechnung_wiederherstellen", { rechnung });
    expect(day("2025-01-13")).toHaveLength(1);
  });

  it("zeigt direkt bezahlt erfasste Rechnungen ohne Fälligkeit im Tagebuch neben eigenem Text", async () => {
    const { app, invoice } = await setup();
    const datum = "2025-06-07";
    run(app, "tagebuch_schreiben", { datum, text: "Eigenleistung" });
    invoice({ betrag: 400, status: "bezahlt", bezahltAm: datum });
    expect(app.query("tagebuch_lesen", { datum })).toMatchObject({
      eintrag: { text: "Eigenleistung" },
      aufgaben: [{ status: "erledigt", termin: null }],
    });
    expect(app.query("tagebuch_liste", {})).toMatchObject([{ datum, aufgaben: [{ status: "erledigt" }] }]);
  });

  it("rundet halbe Cent in der Prognose für Position und Projekt auf", async () => {
    const app = await openApp();
    run(app, "position_anlegen", { name: "Mauerwerk" });
    run(app, "schaetzung_setzen", { position: "Mauerwerk", betrag: 100.5 });
    run(app, "position_aendern", { position: "Mauerwerk", fortschritt: 31 });
    // 10.050 Cent × 69 % = 6.934,5 Cent.
    expect(costs(app, "Mauerwerk").prognose).toBe(69.35);
    expect(dashboard(app).gesamt.prognose).toBe(69.35);
  });

  it("rechnet das Beispiel der Spezifikation: 10.000 € / 50 % / 6.000 € ergibt 11.000 €", async () => {
    const { app, invoice } = await setup();
    run(app, "schaetzung_setzen", { position: "Mauerwerk", betrag: 10_000 });
    run(app, "position_aendern", { position: "Mauerwerk", fortschritt: 50 });
    invoice({ betrag: 6000, aufteilung: [{ position: "Mauerwerk" }] });
    expect(costs(app, "Mauerwerk")).toMatchObject({ prognose: 11_000, warnung: false });
    run(app, "position_aendern", { position: "Mauerwerk", fortschritt: 100 });
    expect(costs(app, "Mauerwerk").prognose).toBe(6000);
  });

  it("summiert über den Baum und lässt Schätzungen nur bei Blättern zu", async () => {
    const { app, invoice } = await setup();
    run(app, "schaetzung_setzen", { position: "Mauerwerk", betrag: 1000 });
    run(app, "schaetzung_setzen", { position: "Decke", betrag: 2000, begruendung: "erste Zahl" });
    run(app, "schaetzung_setzen", { position: "Decke", betrag: 2500 });
    expect(() => run(app, "schaetzung_setzen", { position: "Rohbau", betrag: 1 })).toThrow(/Summe/);
    invoice({ betrag: 300, aufteilung: [{ position: "Rohbau" }] });
    invoice({ betrag: 100, status: "erwartet" });

    expect(costs(app, "Rohbau")).toMatchObject({ schaetzung: 3500, urspruenglich: 3000, prognose: 3800 });
    const all = dashboard(app);
    expect(all.gesamt).toMatchObject({ offen: 300, erwartet: 100, prognose: 3900, rechnungen: 400 });
    expect(all.ohnePosition).toBe(100);
    expect(all.positionen.map((r) => [r.name, r.tiefe, r.prognose])).toEqual([
      ["Rohbau", 0, 3800],
      ["Mauerwerk", 1, 1000],
      ["Decke", 1, 2500],
    ]);
    expect(all.entwicklung.at(-1)).toMatchObject({ schaetzung: 3500, prognose: 3900 });
    // Archivierte Positionen: Schätzung entfällt, bezahltes Geld bleibt.
    run(app, "position_archivieren", { position: "Rohbau" });
    expect(dashboard(app).gesamt).toMatchObject({ schaetzung: null, prognose: 400 });
  });

  it("warnt, wenn Rechnungen deutlich über Schätzung × Fortschritt liegen", async () => {
    const { app, invoice } = await setup();
    run(app, "schaetzung_setzen", { position: "Mauerwerk", betrag: 10_000 });
    run(app, "position_aendern", { position: "Mauerwerk", fortschritt: 10 });
    invoice({ betrag: 1400, aufteilung: [{ position: "Mauerwerk" }] });
    // 400 € über dem Erarbeiteten: unter der Mindestdifferenz von 500 €.
    expect(costs(app, "Mauerwerk").warnung).toBe(false);
    invoice({ betrag: 200, aufteilung: [{ position: "Mauerwerk" }] });
    expect(costs(app, "Mauerwerk").warnung).toBe(true);
    expect(costs(app, "Rohbau").warnung).toBe(true);
    run(app, "einstellungen_aendern", { warnschwelleBetrag: 1000 });
    expect(costs(app, "Mauerwerk").warnung).toBe(false);
  });
});

describe("Rechnungen", () => {
  it("teilt centgenau auf und prüft die Summe", async () => {
    const { app, invoice } = await setup();
    expect(splitByPercent(10_000, [33.34, 33.33, 33.33])).toEqual([3334, 3333, 3333]);
    expect(splitByPercent(100, [50, 50]).reduce((a, b) => a + b)).toBe(100);
    invoice({
      betrag: 100.01,
      aufteilung: [
        { position: "Mauerwerk", prozent: 50 },
        { position: "Decke", prozent: 50 },
      ],
    });
    expect(invoices(app)[0]!.aufteilung.reduce((sum, a) => sum + Math.round(a.betrag * 100), 0)).toBe(10_001);
    const half = (betrag: number) => [
      { position: "Mauerwerk", betrag },
      { position: "Decke", betrag: 40 },
    ];
    expect(() => invoice({ betrag: 100, aufteilung: half(50) })).toThrow(/Aufteilung ergibt/);
    invoice({ betrag: 100, aufteilung: half(60) });
    expect(() => invoice({ betrag: 1.001 })).toThrow(/Nachkommastellen/);
  });

  it("verlangt das PDF ab „offen“, setzt das Zahldatum und erkennt Überfälligkeit", async () => {
    const { app, file } = await setup();
    const create = (input: object) => run(app, "rechnung_erfassen", { kontakt: "Müller Bau", ...input });
    expect(() => create({ betrag: 50 })).toThrow(/braucht das PDF/);
    const id = create({ betrag: 50, status: "erwartet" }).id!;
    expect(() => run(app, "rechnung_aendern", { rechnung: id, status: "offen" })).toThrow(/PDF/);
    run(app, "rechnung_aendern", {
      rechnung: id,
      status: "offen",
      datei: file.hash,
      nummer: "R-7",
      faellig: "2020-01-01",
    });
    expect(invoices(app, { nurUeberfaellige: true })).toHaveLength(1);
    run(app, "rechnung_aendern", { rechnung: "R-7", status: "bezahlt" });
    expect(invoices(app)[0]).toMatchObject({ status: "bezahlt", ueberfaellig: false });
    expect(invoices(app)[0]!.bezahltAm).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    run(app, "rechnung_archivieren", { rechnung: id });
    expect(invoices(app)).toEqual([]);
    expect(dashboard(app).gesamt.prognose).toBe(0);
  });

  it("zeigt Angebote und Rechnungen beim Kontakt und in der Zeitachse", async () => {
    const { app, file, invoice } = await setup();
    const offer = run(app, "angebot_erfassen", {
      position: "Mauerwerk",
      kontakt: "Müller Bau",
      datum: "2026-05-01",
      betrag: 9000,
      datei: file.hash,
    }).id!;
    // Ein Angebot ändert die Schätzung nicht von selbst.
    expect(costs(app, "Mauerwerk").schaetzung).toBeNull();
    run(app, "schaetzung_setzen", { position: "Mauerwerk", betrag: 9000, angebot: offer });
    invoice({ betrag: 10 });
    expect(costs(app, "Mauerwerk").verlauf[0]!.angebot).toMatchObject({ betrag: 9000 });
    const contact = app.query("kontakt_lesen", { kontakt: "Müller Bau" }) as ContactDetail;
    expect(contact).toMatchObject({ rechnungssumme: 10, angebote: [{ betrag: 9000 }] });
    const entries = app.query("zeitachse_lesen", { bereich: "kosten" }) as TimelineEntry[];
    expect(entries.map((e) => e.text.replace(/ /g, " "))).toEqual([
      "Rechnung von „Müller Bau“ über 10,00 € erfasst (offen)",
      "Kostenschätzung „Mauerwerk“ von keine auf 9.000,00 € geändert",
      "Angebot von „Müller Bau“ über 9.000,00 € zu „Mauerwerk“ erfasst",
    ]);
  });

  it("liest den Text eines Rechnungs-PDFs für das LLM", async () => {
    const { app, file } = await setup();
    expect(await extractPdfText(app.getFile(file.hash).path)).toContain("Rechnung R-1 über 6000 Euro");
  });
});
