import { z } from "zod";
import { berlinDate } from "../diary.ts";
import { DomainError } from "../errors.ts";
import { type Loan, type LoanInfo, loanBooking, loanTerms } from "../loanModel.ts";
import { checkTerms, loanBalance } from "../loanPlan.ts";
import { type Command, defineCommand, defineQuery, type NewEvent } from "../registry.ts";
import { standFields } from "../stand.ts";
import type { State } from "../state.ts";

const ref = { kredit: z.uuid(), erwarteteVersion: z.number().int().positive() };
const stream = (id: string) => "loan-" + id;
function invalid(message: string): never {
  throw new DomainError("ungueltig", message);
}
function get(state: State, id: string, allowArchived = false) {
  const loan = state.loans.get(id);
  if (!loan) throw new DomainError("nicht_gefunden", "Kredit nicht gefunden.");
  if (!allowArchived && loan.archiviert) invalid("Dieser Kredit ist archiviert.");
  return loan;
}
function ensureFree(state: State) {
  if ([...state.loans.values()].some((l) => l.vertrag && !l.archiviert))
    invalid(
      "Es kann nur einen aktiven Kreditvertrag geben. Bitte zuerst den bisherigen Vertrag archivieren.",
    );
}
function validate(loan: Loan) {
  const t = loan.konditionen;
  checkTerms(t);
  if (loan.buchungen.some((e) => e.datum < t.start || e.datum > t.bindungBis))
    invalid("Buchungen müssen zwischen Zusage und Zinsbindungsende liegen.");
  // Auch rückdatierte Änderungen müssen alle späteren Buchungen zulassen.
  loanBalance(loan, t.bindungBis);
  loanBalance({ ...loan, buchungen: loan.buchungen.map((e) => ({ ...e, geplant: false })) }, t.bindungBis);
}
export const loanCommands: Command[] = [
  defineCommand({
    name: "kreditangebot_anlegen",
    title: "Kreditangebot anlegen",
    description: "Bankkonditionen in Euro und Prozent zum Vergleich erfassen. Es erfolgt kein Bankauftrag.",
    input: z.object({ konditionen: loanTerms }),
    handle(_state, { konditionen }, { newId }) {
      checkTerms(konditionen);
      const loanId = newId();
      return [{ streamId: stream(loanId), type: "LoanOffered", data: { loanId, terms: konditionen } }];
    },
  }),
  defineCommand({
    name: "kredit_aendern",
    title: "Konditionen korrigieren",
    description: "Korrigiert alle Konditionen ab Vertragsbeginn. Bestehende Buchungen werden erneut geprüft.",
    input: z.object({ ...ref, konditionen: loanTerms }),
    handle(state, { kredit, erwarteteVersion, konditionen }) {
      const loan = get(state, kredit);
      validate({ ...loan, konditionen });
      return [
        {
          streamId: stream(kredit),
          type: "LoanTermsChanged",
          data: { loanId: kredit, terms: konditionen },
          expectedVersion: erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "kredit_abschliessen",
    title: "Vertrag erfassen",
    description: "Kennzeichnet ein Angebot als bei der Bank abgeschlossen. Nur ein Vertrag kann aktiv sein.",
    input: z.object(ref),
    handle(state, { kredit, erwarteteVersion }) {
      const loan = get(state, kredit);
      if (loan.vertrag) return [];
      ensureFree(state);
      return [
        {
          streamId: stream(kredit),
          type: "LoanSigned",
          data: { loanId: kredit },
          expectedVersion: erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "kredit_archivieren",
    title: "Kredit archivieren oder zurückholen",
    description:
      "Blendet einen Vertrag oder ein Angebot aus oder wieder ein. Alle Buchungen bleiben erhalten.",
    input: z.object({ ...ref, archiviert: z.boolean() }),
    handle(state, { kredit, erwarteteVersion, archiviert }) {
      const loan = get(state, kredit, true);
      if (loan.archiviert === archiviert) return [];
      if (!archiviert && loan.vertrag) ensureFree(state);
      return [
        {
          streamId: stream(kredit),
          type: "LoanArchiveChanged",
          data: { loanId: kredit, archived: archiviert },
          expectedVersion: erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "kredit_buchen",
    title: "Kreditbuchung erfassen",
    description:
      "Auszahlung, Rate, Zinszahlung, Sondertilgung oder Gebühr in Euro erfassen. Optional eine bestehende Buchung korrigieren oder einen Planeintrag bestätigen. Keine Banktransaktion.",
    input: z.object({ ...ref, buchung: loanBooking, ersetzt: z.uuid().optional() }),
    handle(state, { kredit, erwarteteVersion, buchung, ersetzt }, { newId }) {
      const loan = get(state, kredit);
      if (!loan.vertrag) invalid("Buchungen sind erst nach Vertragsabschluss möglich.");
      if (!buchung.geplant && buchung.datum > berlinDate())
        invalid("Künftige Buchungen bitte als geplant erfassen.");
      if (ersetzt && !loan.buchungen.some((e) => e.id === ersetzt)) invalid("Buchung nicht gefunden.");
      const entry = { ...buchung, id: newId() };
      validate({ ...loan, buchungen: [...loan.buchungen.filter((e) => e.id !== ersetzt), entry] });
      const common = { streamId: stream(kredit), expectedVersion: erwarteteVersion };
      const events: NewEvent[] = [];
      if (ersetzt)
        events.push({ ...common, type: "LoanReversed", data: { loanId: kredit, entryId: ersetzt } });
      events.push({ ...common, type: "LoanBooked", data: { loanId: kredit, entry } });
      return events;
    },
  }),
  defineCommand({
    name: "kredit_stornieren",
    title: "Kreditbuchung stornieren",
    description: "Nimmt eine einzelne Buchung oder Planung zurück.",
    input: z.object({ ...ref, buchung: z.uuid() }),
    handle(state, { kredit, erwarteteVersion, buchung }) {
      const loan = get(state, kredit);
      if (!loan.buchungen.some((e) => e.id === buchung)) invalid("Buchung nicht gefunden.");
      validate({ ...loan, buchungen: loan.buchungen.filter((e) => e.id !== buchung) });
      return [
        {
          streamId: stream(kredit),
          type: "LoanReversed",
          data: { loanId: kredit, entryId: buchung },
          expectedVersion: erwarteteVersion,
        },
      ];
    },
  }),
];

export const loanQueries = [
  defineQuery({
    name: "kredite_lesen",
    title: "Kreditangebote und Vertrag",
    description: "Konditionen und Buchungen in Euro. Geplante Buchungen zählen nicht zum Ist-Stand.",
    historic: true,
    input: z.object({ ...standFields, mitArchivierten: z.boolean().default(false) }),
    run({ state }, input): LoanInfo[] {
      return [...state.loans.values()]
        .filter((l) => !l.archiviert || input.mitArchivierten)
        .map((l) => ({ ...l, version: state.streamVersions.get(stream(l.id))! }));
    },
  }),
  defineQuery({
    name: "kreditstand_lesen",
    title: "Kreditstand berechnen",
    description:
      "Ist-Stand bis zum Stichtag einschließlich. Alle Geldbeträge in Cent. Zinsen enden mit der Bindung.",
    historic: true,
    input: z.object({ ...standFields, kredit: z.uuid(), stichtag: z.iso.date().optional() }),
    run({ state }, input) {
      const loan = get(state, input.kredit, true);
      if (!loan.vertrag) invalid("Noch kein Vertrag.");
      const { monate, anteile, ...balance } = loanBalance(loan, input.stichtag ?? berlinDate());
      return balance;
    },
  }),
];
