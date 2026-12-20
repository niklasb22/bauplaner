import { DomainError } from "./errors.ts";
import type { Loan, LoanEntry, LoanTerms } from "./loanModel.ts";
import { formatCents, toCents } from "./money.ts";

function invalid(message: string): never {
  throw new DomainError("ungueltig", message);
}

export function checkTerms(t: LoanTerms) {
  if (t.bindungBis <= t.start || Number(t.bindungBis.slice(0, 4)) - Number(t.start.slice(0, 4)) > 80)
    invalid("Die Zinsbindung muss nach dem Beginn enden und darf höchstens 80 Jahre umfassen.");
  if (t.bereitZins && !t.bereitAb) invalid("Bitte den Beginn der Bereitstellungszinsen angeben.");
  if (t.bereitAb && t.bereitAb < t.start) invalid("Bereitstellungszinsen können erst ab Zusage beginnen.");
  if (t.tilgungAb && (t.tilgungAb.slice(0, 7) < t.start.slice(0, 7) || t.tilgungAb > t.bindungBis))
    invalid("Der erste Ratenmonat muss in die Zinsbindung fallen.");
}

export function addMonths(day: string, count: number) {
  const d = new Date(day);
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + count, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  first.setUTCDate(Math.min(last.getUTCDate(), d.getUTCDate()));
  return first.toISOString().slice(0, 10);
}

export const initialRate = (t: LoanTerms) => (100 * t.rate * 12) / t.summe - t.sollzins;
export const monthlyRate = (amount: number, interest: number, repayment: number) =>
  Math.round((amount * (interest + repayment)) / 12) / 100;

export interface LoanMonth {
  datum: string;
  auszahlung: number;
  soll: number;
  bereit: number;
  tilgung: number;
  sonder: number;
  zahlung: number;
  rest: number;
  abrufbar: number;
  vorschlag: number;
  vorschlagTilgung: number;
  bereitVorschlag: number;
}
export interface LoanSplit {
  zins: number;
  tilgung: number;
  rest: number;
}
export interface LoanBalance {
  abgerufen: number;
  rest: number;
  abrufbar: number;
  soll: number;
  bereit: number;
  sollOffen: number;
  bereitOffen: number;
  sonder: number;
  gebuehren: number;
  gezahlt: number;
  monate: LoanMonth[];
  anteile: Record<string, LoanSplit>;
}

// Beträge in Cent. Zinsen als ungerundete Brüche bis zur Zahlung bzw. Monatsabrechnung.
function interest(rate: number, basis: number) {
  const divisor = BigInt(basis) * 1_000_000n;
  const factor = BigInt(Math.round(rate * 10000));
  let numerator = 0n;
  return {
    add(cents: number, days: number) {
      numerator += BigInt(cents) * factor * BigInt(days);
    },
    settle() {
      const amount = Number((numerator + divisor / 2n) / divisor);
      numerator = 0n;
      return amount;
    },
  };
}

/** Auszahlungen gelten ab Tagesbeginn, Tilgungen zum Tagesende. Am Monatsende
 * werden Zinsen fällig, aber ohne Buchung weder bezahlt noch kapitalisiert.
 * Ab forecastFrom ergänzt die Vorschau fehlende Monatsraten und Zinszahlungen. */
export function loanBalance(loan: Loan, until: string, forecastFrom?: string): LoanBalance {
  const t = loan.konditionen;
  checkTerms(t);
  const limit = toCents(t.summe);
  const b: LoanBalance = {
    abgerufen: 0,
    rest: 0,
    abrufbar: limit,
    soll: 0,
    bereit: 0,
    sollOffen: 0,
    bereitOffen: 0,
    sonder: 0,
    gebuehren: 0,
    gezahlt: 0,
    monate: [],
    anteile: {},
  };
  const end = until < t.bindungBis ? until : t.bindungBis;
  const entries = loan.buchungen
    .filter((e) => e.datum <= end && (!e.geplant || (forecastFrom && e.datum >= forecastFrom)))
    .sort(
      (a, b) =>
        a.datum.localeCompare(b.datum) || Number(b.art === "auszahlung") - Number(a.art === "auszahlung"),
    );
  let next = 0;
  let firstRate = t.tilgungAb?.slice(0, 7);
  let fullMonth: string | undefined;
  let annual = 0;
  const basis = t.methode === "ACT/365" ? 365 : 360;
  const normal = interest(t.sollzins, basis);
  const standby = interest(t.bereitZins * 12, basis);
  for (let first = t.start.slice(0, 7) + "-01"; first <= end; first = addMonths(first, 1)) {
    const month = first.slice(0, 7);
    if (month.endsWith("-01")) annual = 0;
    const last = new Date(Date.parse(addMonths(first, 1)) - 86400000).toISOString().slice(0, 10);
    const close = last < end ? last : end;
    const row: LoanMonth = {
      datum: close,
      auszahlung: 0,
      soll: 0,
      bereit: 0,
      tilgung: 0,
      sonder: 0,
      zahlung: 0,
      rest: 0,
      abrufbar: 0,
      vorschlag: 0,
      vorschlagTilgung: 0,
      bereitVorschlag: 0,
    };
    // Der Februar erhält bei 30/360 am letzten Tag die fehlenden Zinstage, der 31. zählt nicht.
    const day = (date: string, after = false) => {
      if (date < first) return 0;
      const n = Number(date.slice(8)) - (after ? 0 : 1);
      return t.methode === "30/360" ? (after && date === last ? 30 : Math.min(n, 30)) : n;
    };
    let cursor = day(t.start);
    const free = t.bereitAb && t.bereitAb <= close ? day(t.bereitAb) : 32;
    function accrue(to: number) {
      normal.add(b.rest, to - cursor);
      standby.add(b.abrufbar, Math.max(0, to - Math.max(cursor, free)));
      cursor = to;
    }
    function billNormal() {
      const amount = normal.settle();
      row.soll += amount;
      b.soll += amount;
      b.sollOffen += amount;
    }
    function billStandby() {
      const amount = standby.settle();
      row.bereit += amount;
      b.bereit += amount;
      b.bereitOffen += amount;
    }
    let ratePosted = false;
    function book(e: LoanEntry) {
      const amount = toCents(e.betrag);
      const fail = (why: string) => invalid(e.datum + " · " + why);
      let zins = 0,
        tilgung = 0;
      if (e.art === "auszahlung") {
        if (amount > b.abrufbar) fail("Abrufbar sind nur " + formatCents(b.abrufbar) + ".");
        b.abgerufen += amount;
        b.abrufbar -= amount;
        b.rest += amount;
        row.auszahlung += amount;
        if (!b.abrufbar) {
          fullMonth = month;
          firstRate ??= addMonths(first, 1).slice(0, 7);
        }
      } else {
        switch (e.art) {
          case "gebuehr":
            b.gebuehren += amount;
            break;
          case "bereitstellung":
            billStandby();
            if (amount > b.bereitOffen) fail("Offene Bereitstellungszinsen: " + formatCents(b.bereitOffen));
            b.bereitOffen -= amount;
            break;
          case "zinsen":
          case "rate":
            billNormal();
            zins = Math.min(b.sollOffen, amount);
            if (e.art === "zinsen" && amount > zins) fail("Offene Sollzinsen: " + formatCents(zins));
            b.sollOffen -= zins;
            tilgung = amount - zins;
            if (e.art === "rate") ratePosted = true;
            break;
          case "sondertilgung":
            if (t.sonderNachVollauszahlung && (!fullMonth || month <= fullMonth))
              fail("Sondertilgung erst im Folgemonat der Vollauszahlung möglich.");
            if (amount < toCents(t.sonderMinimum))
              fail("Die Mindestsondertilgung ist " + formatCents(toCents(t.sonderMinimum)) + ".");
            annual += amount;
            if (t.sonderProzent !== null && annual > Math.round((limit * t.sonderProzent) / 100))
              fail("Jahresgrenze für Sondertilgungen überschritten.");
            b.sonder += amount;
            row.sonder += amount;
            tilgung = amount;
            break;
        }
        if (tilgung > b.rest) fail("Tilgung übersteigt die Restschuld von " + formatCents(b.rest) + ".");
        b.rest -= tilgung;
        row.tilgung += tilgung;
        b.gezahlt += amount;
        row.zahlung += amount;
      }
      b.anteile[e.id] = { zins, tilgung, rest: b.rest };
    }
    while (next < entries.length && entries[next]!.datum <= close) {
      const e = entries[next++]!;
      if (e.datum < t.start) invalid("Buchung vor Vertragsbeginn.");
      accrue(day(e.datum, e.art !== "auszahlung"));
      book(e);
    }
    accrue(day(close, true));
    billNormal();
    billStandby();
    if (forecastFrom && close >= forecastFrom) {
      const regular = firstRate && month >= firstRate && !ratePosted;
      const principal = regular ? Math.min(b.rest, Math.max(0, toCents(t.rate) - b.sollOffen)) : 0;
      row.vorschlag = b.sollOffen + principal;
      row.vorschlagTilgung = principal;
      row.bereitVorschlag = b.bereitOffen;
      row.zahlung += row.vorschlag + row.bereitVorschlag;
      row.tilgung += principal;
      b.rest -= principal;
      b.gezahlt += row.vorschlag + row.bereitVorschlag;
      b.sollOffen = 0;
      b.bereitOffen = 0;
    }
    row.rest = b.rest;
    row.abrufbar = b.abrufbar;
    b.monate.push(row);
    if (!b.rest && !b.abrufbar && !b.sollOffen && !b.bereitOffen && next === entries.length) break;
  }
  return b;
}
