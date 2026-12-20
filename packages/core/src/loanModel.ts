import { z } from "zod";
import { euro } from "./money.ts";

const positive = euro.refine((n) => n > 0, "Betrag muss positiv sein");
const percent = z
  .number()
  .min(0)
  .max(100)
  .refine((n) => Math.abs(n * 10000 - Math.round(n * 10000)) < 1e-6, "Maximal vier Nachkommastellen");
const date = z.iso
  .date()
  .refine((d) => d >= "1900-01-01" && d < "2200-01-01", "Datum außerhalb des Planungszeitraums");
export const loanTerms = z.object({
  bank: z.string().trim().min(1).max(120),
  bezeichnung: z.string().trim().max(120),
  summe: positive,
  sollzins: percent.describe("Prozent pro Jahr"),
  effektivzins: percent.nullable().describe("Effektiver Jahreszins laut Angebot"),
  rate: positive.describe("Monatliche Annuität in Euro"),
  start: date.describe("Zusage oder geplanter Beginn"),
  bindungBis: date.describe("Letzter Tag der Sollzinsbindung"),
  bereitAb: date.nullable().describe("Erster verzinster Tag des nicht abgerufenen Kapitals"),
  bereitZins: percent.describe("Bereitstellungszins in Prozent pro Monat"),
  methode: z.enum(["30/360", "ACT/365", "ACT/360"]),
  tilgungAb: date.nullable().describe("Erster Ratenmonat, sonst Folgemonat der Vollauszahlung"),
  sonderProzent: percent.nullable().describe("Jahresgrenze in Prozent der Zusage, null ohne Grenze"),
  sonderMinimum: euro,
  sonderNachVollauszahlung: z.boolean(),
  notiz: z.string().max(4000),
});
export const loanKinds = {
  auszahlung: "Auszahlung",
  rate: "Rate",
  sondertilgung: "Sondertilgung",
  zinsen: "Sollzinsen",
  bereitstellung: "Bereitstellungszinsen",
  gebuehr: "Gebühr",
} as const;
export const loanBooking = z.object({
  datum: date,
  art: z.enum(Object.keys(loanKinds) as (keyof typeof loanKinds)[]),
  betrag: positive,
  notiz: z.string().trim().max(500),
  geplant: z.boolean().describe("Nur in der Vorschau berücksichtigen"),
});
export type LoanTerms = z.infer<typeof loanTerms>;
export type LoanBooking = z.infer<typeof loanBooking>;
export type LoanEntry = LoanBooking & { id: string };
export interface Loan {
  id: string;
  konditionen: LoanTerms;
  vertrag: boolean;
  archiviert: boolean;
  buchungen: LoanEntry[];
}
export type LoanInfo = Loan & { version: number };
