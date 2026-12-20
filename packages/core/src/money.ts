// Geld wird als ganze Cent gespeichert und gerechnet, damit keine Rundungsfehler entstehen.
// Ein- und Ausgaben (Oberfläche, MCP) sind Euro.
import { z } from "zod";

export const euro = z
  .number()
  .min(0)
  .max(1_000_000_000)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Höchstens zwei Nachkommastellen")
  .describe("Betrag in Euro brutto, z. B. 1234.56");

export const toCents = (value: number): number => Math.round(value * 100);
export const toEuro = (cents: number): number => cents / 100;

const currency = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
export const formatCents = (cents: number): string => currency.format(cents / 100);

/**
 * Teilt einen Betrag nach Prozentsätzen auf. Der Rundungsrest geht an den größten Anteil, damit die
 * Summe exakt stimmt (RE-05).
 */
export function splitByPercent(totalCents: number, percents: number[]): number[] {
  const parts = percents.map((p) => Math.round((totalCents * p) / 100));
  const rest = totalCents - parts.reduce((sum, p) => sum + p, 0);
  const largest = percents.indexOf(Math.max(...percents));
  parts[largest]! += rest;
  return parts;
}
