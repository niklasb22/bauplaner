import {
  addMonths,
  type LoanBooking,
  type LoanEntry,
  type LoanInfo,
  type LoanTerms,
  loanBalance,
  monthlyRate,
} from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import { openApp, UI } from "./helpers.ts";

const terms: LoanTerms = {
  bank: "Anbieter A",
  bezeichnung: "Bau",
  summe: 120000,
  sollzins: 3,
  effektivzins: 3.1,
  rate: 500,
  start: "2024-01-01",
  bindungBis: "2033-12-31",
  bereitAb: "2024-02-01",
  bereitZins: 0.2,
  methode: "30/360",
  tilgungAb: null,
  sonderMinimum: 1000,
  sonderProzent: 5,
  sonderNachVollauszahlung: true,
  notiz: "",
};
function entry(datum: string, art: LoanBooking["art"], betrag: number, geplant = false): LoanEntry {
  return { datum, art, betrag, geplant, id: datum + art, notiz: "" };
}
function calc(buchungen: LoanEntry[], until: string, changes: Partial<LoanTerms> = {}, from?: string) {
  return loanBalance(
    { konditionen: { ...terms, ...changes }, id: "1", archiviert: false, vertrag: true, buchungen },
    until,
    from,
  );
}
const half = entry("2024-01-01", "auszahlung", 60000);
const full = entry("2024-01-01", "auszahlung", 120000);
describe("Kreditplanung", () => {
  it("trennt Restschuld und ungenutzten Kredit ab dem ersten kostenpflichtigen Tag", () => {
    const b = calc([half, entry("2024-02-16", "auszahlung", 30000)], "2024-02-29");
    expect(b.monate).toMatchObject([
      { soll: 15000, bereit: 0 },
      { soll: 18750, bereit: 9000 },
    ]);
    expect(b).toMatchObject({
      abgerufen: 9000000,
      rest: 9000000,
      abrufbar: 3000000,
      sollOffen: 33750,
      bereitOffen: 9000,
    });
    expect(calc([], "2024-02-29", { bereitAb: "2024-02-16" }).bereit).toBe(12000);
  });
  it("rechnet Schaltjahre, Monatsenden und Auszahlungen am letzten Tag", () => {
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(monthlyRate(120000, 3, 2)).toBe(500);
    expect(calc([full], "2024-02-29", { methode: "ACT/365" }).soll).toBe(30575 + 28603);
    expect(calc([full], "2024-02-29", { methode: "ACT/360" }).soll).toBe(60000);
    expect(calc([entry("2024-01-31", "auszahlung", 120000)], "2024-01-31", { methode: "ACT/360" }).soll).toBe(
      1000,
    );
  });
  it("berechnet Ratenanteile und reduziert den Kreditrahmen auch nach Tilgung dauerhaft", () => {
    const b = calc(
      [
        full,
        entry("2024-01-31", "zinsen", 300),
        entry("2024-02-29", "rate", 500),
        entry("2024-02-29", "sondertilgung", 1000),
      ],
      "2024-03-31",
    );
    expect(b.anteile["2024-02-29rate"]).toMatchObject({ zins: 30000, tilgung: 20000 });
    expect(b).toMatchObject({
      rest: 11880000,
      abrufbar: 0,
      sollOffen: 29700,
      bereitOffen: 0,
      sonder: 100000,
      gezahlt: 180000,
    });
  });
  it("beachtet die Sondertilgung je Kalenderjahr, Minimum, Überzahlung und Vollauszahlung", () => {
    const special = entry("2024-02-29", "sondertilgung", 6000);
    expect(() => calc([half, special], "2024-03-31")).toThrow(/Vollauszahlung/);
    expect(() => calc([full, special, entry("2024-04-30", "sondertilgung", 1000)], "2024-12-31")).toThrow(
      /Jahresgrenze/,
    );
    expect(() => calc([full, entry("2024-02-01", "sondertilgung", 999)], "2024-03-01")).toThrow(/Mindest/);
    expect(calc([full, special, entry("2025-01-31", "sondertilgung", 6000)], "2025-01-31").sonder).toBe(
      1200000,
    );
    expect(() => calc([full, half], "2024-01-31")).toThrow(/Abrufbar/);
    expect(() => calc([full, entry("2024-01-31", "rate", 121000)], "2024-01-31")).toThrow(/Restschuld/);
  });
  it("plant erst nach Vollauszahlung und bucht keine simulierten Raten", () => {
    const draws = [half, entry("2024-02-01", "auszahlung", 60000, true)];
    expect(calc(draws, "2024-03-31").rest).toBe(6000000);
    const plan = calc(draws, "2024-03-31", {}, "2024-01-01");
    expect(plan.monate).toMatchObject([
      { vorschlag: 15000 },
      { vorschlag: 30000 },
      { vorschlag: 50000, tilgung: 20000 },
    ]);
    expect(
      calc(
        [full, entry("2024-01-31", "zinsen", 300), entry("2024-02-29", "rate", 500)],
        "2024-02-29",
        {},
        "2024-02-29",
      ).rest,
    ).toBe(11980000);
  });
  it("trennt Pläne von Ist-Werten, prüft Versionskonflikte, Stornos, Historie und genau einen Vertrag", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const create = () => run("kreditangebot_anlegen", { konditionen: terms }).id!;
    const first = create(),
      second = create();
    const read = () => (app.query("kredite_lesen", {}) as LoanInfo[]).find((l) => l.id === first)!;
    const ref = () => ({ kredit: first, erwarteteVersion: read().version });
    const before = run("kredit_abschliessen", ref());
    expect(() => run("kredit_abschliessen", { kredit: second, erwarteteVersion: 1 })).toThrow(/nur einen/);
    const post = (buchung: LoanEntry) => run("kredit_buchen", { ...ref(), buchung });
    post({ ...half, geplant: true });
    expect(loanBalance(read(), "2024-01-31").rest).toBe(0);
    run("kredit_buchen", { ...ref(), buchung: half, ersetzt: read().buchungen[0]!.id });
    expect(read().buchungen).toHaveLength(1);
    expect(() => run("kredit_aendern", { ...ref(), erwarteteVersion: 1, konditionen: terms })).toThrow(
      /Version/,
    );
    expect(() => run("kredit_aendern", { ...ref(), konditionen: { ...terms, summe: 10 } })).toThrow(
      /Abrufbar/,
    );
    post(entry("2024-02-29", "bereitstellung", 120));
    expect(() => run("kredit_stornieren", { ...ref(), buchung: read().buchungen[0]!.id })).not.toThrow();
    expect(app.query("kreditstand_lesen", { kredit: first, stichtag: "2024-02-29" })).toMatchObject({
      rest: 0,
      bereitOffen: 12000,
    });
    expect(app.query("kredite_lesen", { standSeq: before.standSeq })).toMatchObject([
      { vertrag: true, buchungen: [] },
      { vertrag: false },
    ]);
    const archive = run("kredit_archivieren", { ...ref(), archiviert: true });
    expect(archive.geaendert).toBe(true);
    run("kredit_abschliessen", { kredit: second, erwarteteVersion: 1 });
    expect(() =>
      run("kredit_archivieren", { kredit: first, erwarteteVersion: 8, archiviert: false }),
    ).toThrow(/nur einen/);
  });
});
