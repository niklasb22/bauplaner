import { z } from "zod";
import { resolveOffer } from "./commands/costs.ts";
import { contactRef, positionRef } from "./commands/shared.ts";
import { activeInvoices, type Costs, costTree, type InvoiceSums, isOverdue, sumOf } from "./costs.ts";
import { berlinDate, type DiaryHit, mentionsOf } from "./diary.ts";
import { type InvoiceStatus, invoiceStatus, upcastEvent } from "./events.ts";
import { toEuro } from "./money.ts";
import { defineQuery, type Query, type QueryContext } from "./registry.ts";
import { standFields } from "./stand.ts";
import { applyEvent, type Invoice, initialState, type Offer, type State } from "./state.ts";
import { activeChildren, positionPath, resolveContact, resolvePosition } from "./tree.ts";
import { pagesMentioning, type WikiLink } from "./wiki.ts";

// Alle Beträge in den Antworten sind Euro brutto.

export interface InvoiceInfo {
  id: string;
  kontakt: { id: string; name: string };
  status: InvoiceStatus;
  betrag: number;
  nummer: string;
  datum: string | null;
  faellig: string | null;
  bezahltAm: string | null;
  notiz: string;
  datei: { hash: string; name: string } | null;
  aufteilung: { positionId: string; pfad: string; betrag: number }[];
  ueberfaellig: boolean;
  archiviert: boolean;
  version: number;
}

export interface OfferInfo {
  id: string;
  positionId: string;
  pfad: string;
  kontakt: { id: string; name: string };
  datum: string;
  betrag: number;
  notiz: string;
  datei: { hash: string; name: string };
  /** In der gewählten Reihenfolge, die letzte ist die aktuelle. */
  fassungen: OfferVersionInfo[];
  archiviert: boolean;
  version: number;
}

export interface OfferDetail extends OfferInfo {
  erwaehnungen: DiaryHit[];
  wissen: WikiLink[];
}

export interface OfferVersionInfo {
  nummer: number;
  datum: string;
  betrag: number;
  aenderung: string;
  datei: { hash: string; name: string };
}

export interface CostSummary {
  schaetzung: number | null;
  urspruenglich: number | null;
  erwartet: number;
  offen: number;
  bezahlt: number;
  rechnungen: number;
  prognose: number;
}

export interface CostRow extends CostSummary {
  id: string;
  name: string;
  pfad: string;
  tiefe: number;
  hatKinder: boolean;
  fortschritt: number;
  /** Rechnungen deutlich über Schätzung × Fortschritt. */
  warnung: boolean;
}

export interface CostDashboard {
  gesamt: CostSummary;
  /** Rechnungen ohne (sichtbare) Position. */
  ohnePosition: number;
  ueberfaellig: { anzahl: number; betrag: number };
  positionen: CostRow[];
  /** Stand am Ende jedes Tages mit Änderungen. */
  entwicklung: { datum: string; schaetzung: number; prognose: number }[];
}

export interface EstimateEntry {
  betrag: number | null;
  begruendung: string;
  angebot: { id: string; betrag: number; kontakt: string } | null;
  zeitpunkt: string;
}

export interface PositionCostDetail extends CostSummary {
  warnung: boolean;
  /** Eigene Schätzung, die wegen Unterpositionen nicht mitzählt. */
  nichtGezaehlt: number | null;
  verlauf: EstimateEntry[];
  angebote: OfferInfo[];
  rechnungen_liste: InvoiceInfo[];
}

const contactOf = (state: State, id: string) => ({ id, name: state.contacts.get(id)?.name ?? "?" });
const fileOf = (state: State, hash: string) => ({ hash, name: state.files.get(hash)?.name ?? "?" });
const pathOf = (state: State, id: string) => {
  const position = state.positions.get(id);
  return position ? positionPath(state, position) : "?";
};

export const invoiceInfo = (state: State, invoice: Invoice, today = berlinDate()): InvoiceInfo => ({
  id: invoice.id,
  kontakt: contactOf(state, invoice.contactId),
  status: invoice.status,
  betrag: toEuro(invoice.amountCents),
  nummer: invoice.number,
  datum: invoice.date,
  faellig: invoice.dueDate,
  bezahltAm: invoice.paidDate,
  notiz: invoice.note,
  datei: invoice.fileHash ? fileOf(state, invoice.fileHash) : null,
  aufteilung: invoice.shares.map((s) => ({
    positionId: s.positionId,
    pfad: pathOf(state, s.positionId),
    betrag: toEuro(s.amountCents),
  })),
  ueberfaellig: !invoice.archived && isOverdue(invoice, today),
  archiviert: invoice.archived,
  version: state.streamVersions.get(`invoice-${invoice.id}`) ?? 0,
});

export const offerInfo = (state: State, offer: Offer): OfferInfo => ({
  id: offer.id,
  positionId: offer.positionId,
  pfad: pathOf(state, offer.positionId),
  kontakt: contactOf(state, offer.contactId),
  datum: offer.date,
  betrag: toEuro(offer.amountCents),
  notiz: offer.note,
  datei: fileOf(state, offer.fileHash),
  fassungen: offer.versions.map((v, index) => ({
    nummer: index + 1,
    datum: v.date,
    betrag: toEuro(v.amountCents),
    aenderung: v.note,
    datei: fileOf(state, v.fileHash),
  })),
  archiviert: offer.archived,
  version: state.streamVersions.get(`offer-${offer.id}`) ?? 0,
});

const sums = (invoices: InvoiceSums) => ({
  erwartet: toEuro(invoices.erwartet),
  offen: toEuro(invoices.offen),
  bezahlt: toEuro(invoices.bezahlt),
  rechnungen: toEuro(sumOf(invoices)),
});

const summary = (costs: Costs): CostSummary => ({
  schaetzung: costs.estimate === null ? null : toEuro(costs.estimate),
  urspruenglich: costs.original === null ? null : toEuro(costs.original),
  ...sums(costs.invoices),
  prognose: toEuro(costs.forecast),
});

/** Schätzung und Prognose am Ende jedes Tages, an dem sich etwas daran geändert hat. */
function development(events: QueryContext["events"]): CostDashboard["entwicklung"] {
  const state = initialState();
  const result: CostDashboard["entwicklung"] = [];
  let day = "";
  const close = () => {
    const { total } = costTree(state);
    if (total.estimate === null && total.forecast === 0) return;
    const value = { datum: day, schaetzung: toEuro(total.estimate ?? 0), prognose: toEuro(total.forecast) };
    const last = result.at(-1);
    if (last?.schaetzung !== value.schaetzung || last.prognose !== value.prognose) result.push(value);
  };
  for (const stored of events()) {
    const date = berlinDate(new Date(stored.recordedAt));
    if (day && date !== day) close();
    day = date;
    applyEvent(state, upcastEvent(stored));
  }
  if (day) close();
  return result;
}

function dashboard(state: State, events: QueryContext["events"]): CostDashboard {
  const tree = costTree(state);
  const rows: CostRow[] = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const position of activeChildren(state, parentId)) {
      const costs = tree.positions.get(position.id)!;
      const children = activeChildren(state, position.id);
      rows.push({
        id: position.id,
        name: position.name,
        pfad: positionPath(state, position),
        tiefe: depth,
        hatKinder: children.length > 0,
        fortschritt: position.progress,
        warnung: costs.warning,
        ...summary(costs),
      });
      visit(position.id, depth + 1);
    }
  };
  visit(null, 0);
  const today = berlinDate();
  const overdue = activeInvoices(state).filter((i) => isOverdue(i, today));
  return {
    gesamt: summary(tree.total),
    ohnePosition: toEuro(sumOf(tree.unassigned)),
    ueberfaellig: {
      anzahl: overdue.length,
      betrag: toEuro(overdue.reduce((sum, i) => sum + i.amountCents, 0)),
    },
    positionen: rows,
    entwicklung: development(events),
  };
}

function positionCosts(state: State, positionId: string): PositionCostDetail {
  const position = state.positions.get(positionId)!;
  const costs = costTree(state).positions.get(positionId);
  const history = state.estimates.get(positionId) ?? [];
  const hasChildren = activeChildren(state, positionId).length > 0;
  const own = history.at(-1)?.amountCents ?? null;
  return {
    ...summary(
      costs ?? {
        estimate: null,
        original: null,
        invoices: { erwartet: 0, offen: 0, bezahlt: 0 },
        forecast: 0,
      },
    ),
    warnung: costs?.warning ?? false,
    nichtGezaehlt: hasChildren && own !== null ? toEuro(own) : null,
    verlauf: history.map((entry) => {
      const offer = entry.offerId ? state.offers.get(entry.offerId) : undefined;
      return {
        betrag: entry.amountCents === null ? null : toEuro(entry.amountCents),
        begruendung: entry.reason,
        angebot: offer
          ? {
              id: offer.id,
              betrag: toEuro(offer.amountCents),
              kontakt: contactOf(state, offer.contactId).name,
            }
          : null,
        zeitpunkt: entry.at,
      };
    }),
    angebote: [...state.offers.values()]
      .filter((o) => o.positionId === position.id && !o.archived)
      .map((o) => offerInfo(state, o)),
    rechnungen_liste: activeInvoices(state)
      .filter((i) => i.shares.some((s) => s.positionId === position.id))
      .map((i) => invoiceInfo(state, i)),
  };
}

const byDate = (a: InvoiceInfo, b: InvoiceInfo) =>
  (a.faellig ?? a.datum ?? "9999").localeCompare(b.faellig ?? b.datum ?? "9999");

export const costQueries: Query[] = [
  defineQuery({
    name: "kosten_dashboard",
    title: "Kosten-Dashboard",
    description:
      "Kennzahlen (bezahlt, offen, erwartet, Prognose), Vergleich ursprüngliche ↔ aktuelle Schätzung ↔ " +
      "Prognose, Werte je Position und Entwicklung über die Zeit. Beträge in Euro.",
    historic: true,
    input: z.object({ ...standFields }),
    run: ({ state, events }) => dashboard(state, events),
  }),
  defineQuery({
    name: "position_kosten",
    title: "Kosten einer Position",
    description: "Schätzung mit Verlauf, Prognose, Angebote und Rechnungen einer Position.",
    historic: true,
    input: z.object({ position: positionRef, ...standFields }),
    run: ({ state }, input) =>
      positionCosts(state, resolvePosition(state, input.position, { includeHidden: true }).id),
  }),
  defineQuery({
    name: "rechnungen_lesen",
    title: "Rechnungen auflisten",
    description:
      "Liefert Rechnungen, nach Fälligkeit sortiert. Filter nach Status, Kontakt, Position oder überfällig.",
    historic: true,
    input: z.object({
      status: invoiceStatus.optional(),
      kontakt: contactRef.optional(),
      position: positionRef.optional().describe("Samt Unterpositionen"),
      nurUeberfaellige: z.boolean().default(false),
      mitArchivierten: z.boolean().default(false),
      ...standFields,
    }),
    run({ state }, input): InvoiceInfo[] {
      const contact = input.kontakt && resolveContact(state, input.kontakt, { includeArchived: true }).id;
      const root = input.position && resolvePosition(state, input.position, { includeHidden: true }).id;
      const within = (id: string): boolean => {
        for (
          let p = state.positions.get(id);
          p;
          p = p.parentId ? state.positions.get(p.parentId) : undefined
        ) {
          if (p.id === root) return true;
        }
        return false;
      };
      const today = berlinDate();
      return [...state.invoices.values()]
        .filter(
          (i) =>
            (input.mitArchivierten || !i.archived) &&
            (!input.status || i.status === input.status) &&
            (!contact || i.contactId === contact) &&
            (!root || i.shares.some((s) => within(s.positionId))) &&
            (!input.nurUeberfaellige || isOverdue(i, today)),
        )
        .map((i) => invoiceInfo(state, i, today))
        .sort(byDate);
    },
  }),
  defineQuery({
    name: "angebote_lesen",
    title: "Angebote auflisten",
    description: "Liefert alle Angebote.",
    historic: true,
    input: z.object({ mitArchivierten: z.boolean().default(false), ...standFields }),
    run: ({ state }, input): OfferInfo[] =>
      [...state.offers.values()]
        .filter((o) => input.mitArchivierten || !o.archived)
        .map((o) => offerInfo(state, o))
        .sort((a, b) => b.datum.localeCompare(a.datum)),
  }),
  defineQuery({
    name: "angebot_lesen",
    title: "Angebot lesen",
    description: "Liefert ein Angebot mit allen Fassungen und den Stellen, die darauf verweisen.",
    historic: true,
    input: z.object({ angebot: z.string().describe("ID"), ...standFields }),
    run({ state }, input): OfferDetail {
      const offer = resolveOffer(state, input.angebot);
      return {
        ...offerInfo(state, offer),
        erwaehnungen: mentionsOf(state, "angebot", offer.id),
        wissen: pagesMentioning(state, "angebot", offer.id),
      };
    },
  }),
];
