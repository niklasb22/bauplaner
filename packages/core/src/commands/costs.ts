import { z } from "zod";
import { berlinDate } from "../diary.ts";
import { DomainError } from "../errors.ts";
import { type EventData, invoiceStatus } from "../events.ts";
import { euro, formatCents, splitByPercent, toCents } from "../money.ts";
import { type Command, defineCommand, type NewEvent } from "../registry.ts";
import type { Invoice, State } from "../state.ts";
import { activeChildren, resolveContact, resolvePosition } from "../tree.ts";
import {
  assertNewVersion,
  contactRef,
  expectedVersion,
  positionRef,
  versionIndex,
  versionMove,
  versionNumber,
} from "./shared.ts";

const invalid = (message: string) => new DomainError("ungueltig", message);
const date = z.iso.date().describe("Datum im Format JJJJ-MM-TT");
const note = z.string().max(5000).describe("Notiz");
const fileHash = z.string().describe("Hash eines hochgeladenen PDFs (datei_hochladen oder /api/dateien)");

const allocation = z
  .array(
    z.object({
      position: positionRef,
      betrag: euro.optional(),
      prozent: z.number().min(0).max(100).optional(),
    }),
  )
  .max(50)
  .describe(
    "Aufteilung auf Positionen, entweder überall 'betrag' (Summe = Rechnungsbetrag) oder überall " +
      "'prozent' (Summe 100). Bei nur einer Position kann beides entfallen. Beispiel: " +
      "[{position: 'Rohbau', prozent: 70}, {position: 'Elektro', prozent: 30}]",
  );

function assertPdf(state: State, hash: string) {
  const file = state.files.get(hash);
  if (!file) throw new DomainError("nicht_gefunden", "Die angegebene Datei wurde nicht hochgeladen.");
  if (file.mimeType !== "application/pdf") throw invalid(`„${file.name}“ ist kein PDF.`);
}

function resolveShares(state: State, input: z.infer<typeof allocation>, total: number): Invoice["shares"] {
  if (input.length === 0) return [];
  const ids = input.map((part) => resolvePosition(state, part.position).id);
  if (new Set(ids).size !== ids.length) throw invalid("Jede Position darf nur einmal vorkommen.");
  let amounts: number[];
  if (input.length === 1 && input[0]!.betrag === undefined && input[0]!.prozent === undefined) {
    amounts = [total];
  } else if (input.every((p) => p.prozent !== undefined && p.betrag === undefined)) {
    const percents = input.map((p) => p.prozent!);
    const sum = percents.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 100) > 0.001) throw invalid(`Die Prozente ergeben ${sum} statt 100.`);
    amounts = splitByPercent(total, percents);
  } else if (input.every((p) => p.betrag !== undefined && p.prozent === undefined)) {
    amounts = input.map((p) => toCents(p.betrag!));
    const sum = amounts.reduce((a, b) => a + b, 0);
    if (sum !== total) {
      throw invalid(
        `Die Aufteilung ergibt ${formatCents(sum)}, die Rechnung lautet über ${formatCents(total)}.`,
      );
    }
  } else {
    throw invalid("Bitte überall entweder 'betrag' oder überall 'prozent' angeben.");
  }
  return ids.map((positionId, i) => ({ positionId, amountCents: amounts[i]! }));
}

/** Prüft eine Rechnung als Ganzes (RE-01, RE-03). */
function assertComplete(state: State, invoice: Omit<Invoice, "id" | "archived">) {
  if (invoice.fileHash) assertPdf(state, invoice.fileHash);
  else if (invoice.status !== "erwartet") {
    throw invalid(`Eine Rechnung mit Status „${invoice.status}“ braucht das PDF.`);
  }
}

const invoiceFields = {
  nummer: z.string().trim().max(100).optional().describe("Rechnungsnummer"),
  datum: date.nullable().optional().describe("Rechnungsdatum"),
  faellig: date.nullable().optional().describe("Fälligkeit"),
  bezahltAm: date.nullable().optional().describe("Zahldatum, bei 'bezahlt' ohne Angabe heute"),
  notiz: note.optional(),
  datei: fileHash.nullable().optional(),
};

function resolveInvoice(state: State, ref: string): Invoice {
  const byId = state.invoices.get(ref);
  if (byId) return byId;
  const matches = [...state.invoices.values()].filter((i) => !i.archived && i.number === ref.trim());
  if (matches.length === 1) return matches[0]!;
  if (matches.length === 0) throw new DomainError("nicht_gefunden", `Rechnung „${ref}“ nicht gefunden`);
  throw invalid(`Die Rechnungsnummer „${ref}“ gibt es mehrfach. Bitte die ID verwenden.`);
}

const invoiceRef = z.string().min(1).describe("ID oder eindeutige Rechnungsnummer");

/** Vergleicht die neue Fassung mit der gespeicherten und liefert nur die Änderungen. */
function invoiceChange(old: Invoice, next: Invoice, expected: number | undefined): NewEvent[] {
  const data: Record<string, unknown> = { invoiceId: old.id };
  for (const key of Object.keys(next) as (keyof Invoice)[]) {
    if (key === "id" || key === "archived") continue;
    if (JSON.stringify(next[key]) !== JSON.stringify(old[key])) data[key] = next[key];
  }
  if (Object.keys(data).length === 1) return [];
  return [
    {
      streamId: `invoice-${old.id}`,
      type: "InvoiceChanged",
      data: data as EventData<"InvoiceChanged">,
      expectedVersion: expected,
    },
  ];
}

const offerFields = {
  datum: date.optional(),
  betrag: euro.optional(),
  datei: fileHash.optional(),
  notiz: note.optional(),
};

export function resolveOffer(state: State, id: string) {
  const offer = state.offers.get(id);
  if (!offer) throw new DomainError("nicht_gefunden", "Angebot nicht gefunden");
  return offer;
}

function archiveCommands(): Command[] {
  const kinds = [
    { prefix: "rechnung", title: "Rechnung", stream: "invoice", event: "Invoice" },
    { prefix: "angebot", title: "Angebot", stream: "offer", event: "Offer" },
  ] as const;
  return kinds.flatMap(({ prefix, title, stream, event }) =>
    [true, false].map((archive) => {
      const verb = archive ? "archivieren" : "wiederherstellen";
      return defineCommand({
        name: `${prefix}_${verb}`,
        title: `${title} ${verb}`,
        description: archive
          ? `${title} ausblenden. Zählt dann nicht mehr mit, nichts wird gelöscht.`
          : `${title} zurückholen.`,
        input: z.object({ [prefix]: z.string().describe("ID"), erwarteteVersion: expectedVersion }),
        handle(state, input): NewEvent[] {
          const id = input[prefix] as string;
          const item = prefix === "rechnung" ? resolveInvoice(state, id) : resolveOffer(state, id);
          if (item.archived === archive) return [];
          return [
            {
              streamId: `${stream}-${item.id}`,
              type: `${event}${archive ? "Archived" : "Restored"}`,
              data: { [`${stream}Id`]: item.id },
              expectedVersion: input.erwarteteVersion as number | undefined,
            } as NewEvent,
          ];
        },
      });
    }),
  );
}

export const costCommands: Command[] = [
  defineCommand({
    name: "schaetzung_setzen",
    title: "Kostenschätzung setzen",
    description:
      "Legt die Kostenschätzung einer Position ohne Unterpositionen fest oder ändert sie. Jede Änderung " +
      "bleibt im Verlauf. Beispiel: position 'Mauerwerk EG', betrag 12000, begruendung 'Angebot Müller'.",
    input: z.object({
      position: positionRef,
      betrag: euro.nullable().describe("Euro brutto, null entfernt die Schätzung"),
      begruendung: z.string().trim().max(1000).optional(),
      angebot: z.string().optional().describe("ID eines Angebots als Grundlage"),
    }),
    handle(state, input): NewEvent[] {
      const position = resolvePosition(state, input.position);
      if (input.betrag !== null && activeChildren(state, position.id).length > 0) {
        throw invalid(`„${position.name}“ hat Unterpositionen. Die Schätzung ist deren Summe.`);
      }
      if (input.angebot) resolveOffer(state, input.angebot);
      const amountCents = input.betrag === null ? null : toCents(input.betrag);
      const current = state.estimates.get(position.id)?.at(-1);
      if ((current?.amountCents ?? null) === amountCents && !input.begruendung && !input.angebot) return [];
      return [
        {
          streamId: `cost-${position.id}`,
          type: "EstimateChanged",
          data: {
            positionId: position.id,
            amountCents,
            reason: input.begruendung || undefined,
            offerId: input.angebot,
          },
        },
      ];
    },
  }),
  defineCommand({
    name: "angebot_erfassen",
    title: "Angebot erfassen",
    description:
      "Hängt ein Angebot mit PDF an eine Position. Die Schätzung ändert sich dadurch nicht; dafür " +
      "schaetzung_setzen mit dem Angebot als Grundlage aufrufen.",
    input: z.object({
      position: positionRef,
      kontakt: contactRef,
      datum: date,
      betrag: euro,
      datei: fileHash,
      notiz: note.optional(),
    }),
    handle(state, input, { newId }) {
      assertPdf(state, input.datei);
      const offerId = newId();
      return [
        {
          streamId: `offer-${offerId}`,
          type: "OfferCreated",
          data: {
            offerId,
            positionId: resolvePosition(state, input.position).id,
            contactId: resolveContact(state, input.kontakt).id,
            date: input.datum,
            amountCents: toCents(input.betrag),
            fileHash: input.datei,
            note: input.notiz ?? "",
          },
        },
      ];
    },
  }),
  defineCommand({
    name: "angebot_aendern",
    title: "Angebot ändern",
    description:
      "Ändert Angaben eines Angebots. Datum, Betrag und Datei betreffen die aktuelle Fassung; für ein " +
      "überarbeitetes Angebot angebot_neue_fassung verwenden.",
    input: z.object({
      angebot: z.string().describe("ID"),
      position: positionRef.optional(),
      kontakt: contactRef.optional(),
      ...offerFields,
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const offer = resolveOffer(state, input.angebot);
      if (input.datei) assertPdf(state, input.datei);
      const wanted = {
        positionId: input.position && resolvePosition(state, input.position).id,
        contactId: input.kontakt && resolveContact(state, input.kontakt, { includeArchived: true }).id,
        date: input.datum,
        amountCents: input.betrag === undefined ? undefined : toCents(input.betrag),
        fileHash: input.datei,
        note: input.notiz,
      };
      const changes = Object.fromEntries(
        Object.entries(wanted).filter(([k, v]) => v !== undefined && v !== offer[k as keyof typeof wanted]),
      );
      if (Object.keys(changes).length === 0) return [];
      return [
        {
          streamId: `offer-${offer.id}`,
          type: "OfferChanged",
          data: { offerId: offer.id, ...changes },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "angebot_neue_fassung",
    title: "Neue Angebotsfassung ablegen",
    description:
      "Legt eine überarbeitete Fassung eines Angebots ab, frühere bleiben abrufbar. Sie wird nach Datum " +
      "einsortiert: Die jüngste ist die aktuelle und zählt mit ihrem Betrag, ein nachgereichter alter " +
      "Stand landet an seinem Platz.",
    input: z.object({
      angebot: z.string().describe("ID"),
      datei: fileHash,
      betrag: euro,
      datum: date.optional().describe("Datum dieser Fassung, ohne Angabe heute"),
      aenderung: z.string().trim().max(500).optional().describe("Was sich geändert hat"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const offer = resolveOffer(state, input.angebot);
      assertPdf(state, input.datei);
      assertNewVersion(offer.versions, input.datei);
      const date = input.datum ?? berlinDate();
      return [
        {
          streamId: `offer-${offer.id}`,
          type: "OfferVersionAdded",
          data: {
            offerId: offer.id,
            fileHash: input.datei,
            date,
            amountCents: toCents(input.betrag),
            note: input.aenderung ?? "",
            index: versionIndex(offer.versions, date),
          },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "angebot_fassung_verschieben",
    title: "Angebotsfassung verschieben",
    description:
      "Ändert die Reihenfolge der Fassungen eines Angebots. Die letzte ist die aktuelle und zählt mit " +
      "ihrem Betrag.",
    input: z.object({
      angebot: z.string().describe("ID"),
      fassung: versionNumber.describe("Nummer der Fassung, 1 ist die älteste"),
      nach: versionNumber.describe("Neue Nummer"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const offer = resolveOffer(state, input.angebot);
      const move = versionMove(offer.versions.length, input.fassung, input.nach);
      if (!move) return [];
      return [
        {
          streamId: `offer-${offer.id}`,
          type: "OfferVersionMoved",
          data: { offerId: offer.id, ...move },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "rechnung_erfassen",
    title: "Rechnung erfassen",
    description:
      "Erfasst eine Rechnung. Status 'erwartet' (noch nicht da, nur Rechnungssteller und Betrag nötig), " +
      "'offen' (liegt als PDF vor) oder 'bezahlt'. Aus einem Rechnungs-PDF: erst datei_hochladen, mit " +
      "datei_lesen auslesen, dann diesen Befehl mit datei, betrag, nummer, datum, faellig und aufteilung.",
    input: z.object({
      kontakt: contactRef.describe("Rechnungssteller"),
      betrag: euro,
      status: invoiceStatus.default("offen"),
      ...invoiceFields,
      aufteilung: allocation.optional(),
    }),
    handle(state, input, { newId }) {
      const amountCents = toCents(input.betrag);
      const invoice = {
        contactId: resolveContact(state, input.kontakt).id,
        status: input.status,
        amountCents,
        number: input.nummer ?? "",
        date: input.datum ?? null,
        dueDate: input.faellig ?? null,
        paidDate: input.status === "bezahlt" ? (input.bezahltAm ?? berlinDate()) : null,
        note: input.notiz ?? "",
        fileHash: input.datei ?? null,
        shares: resolveShares(state, input.aufteilung ?? [], amountCents),
      };
      assertComplete(state, invoice);
      const invoiceId = newId();
      return [{ streamId: `invoice-${invoiceId}`, type: "InvoiceCreated", data: { invoiceId, ...invoice } }];
    },
  }),
  defineCommand({
    name: "rechnung_aendern",
    title: "Rechnung ändern",
    description:
      "Ändert eine Rechnung, z. B. von 'erwartet' auf 'offen' samt PDF, oder die Aufteilung. " +
      "Ändert sich der Betrag einer auf mehrere Positionen verteilten Rechnung, muss die Aufteilung mit.",
    input: z.object({
      rechnung: invoiceRef,
      kontakt: contactRef.optional(),
      betrag: euro.optional(),
      status: invoiceStatus.optional(),
      ...invoiceFields,
      aufteilung: allocation.optional(),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const old = resolveInvoice(state, input.rechnung);
      const amountCents = input.betrag === undefined ? old.amountCents : toCents(input.betrag);
      const status = input.status ?? old.status;
      let shares = old.shares;
      if (input.aufteilung) shares = resolveShares(state, input.aufteilung, amountCents);
      else if (amountCents !== old.amountCents && old.shares.length > 0) {
        if (old.shares.length > 1) throw invalid("Bitte die Aufteilung zum neuen Betrag mit angeben.");
        shares = [{ positionId: old.shares[0]!.positionId, amountCents }];
      }
      const pick = <T>(value: T | undefined, previous: T) => (value === undefined ? previous : value);
      const paid = pick(input.bezahltAm, old.paidDate);
      const next: Invoice = {
        ...old,
        contactId: input.kontakt
          ? resolveContact(state, input.kontakt, { includeArchived: true }).id
          : old.contactId,
        status,
        amountCents,
        number: pick(input.nummer, old.number),
        date: pick(input.datum, old.date),
        dueDate: pick(input.faellig, old.dueDate),
        paidDate: status === "bezahlt" ? (paid ?? berlinDate()) : null,
        note: pick(input.notiz, old.note),
        fileHash: pick(input.datei, old.fileHash),
        shares,
      };
      assertComplete(state, next);
      return invoiceChange(old, next, input.erwarteteVersion);
    },
  }),
  ...archiveCommands(),
];
