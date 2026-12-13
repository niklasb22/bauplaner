// Kostenberechnung (KO-04 bis KO-07). Reine Funktionen auf dem Zustand, alle Beträge in Cent.
//
// Prognose = Rechnungen (alle Status) + Schätzung × (1 − Fortschritt).
// Übergeordnete Positionen summieren ihre Unterpositionen. Eine eigene Schätzung zählt nur ohne
// Unterpositionen; eigene Rechnungen zählen immer, denn das Geld fließt ja.
import type { InvoiceStatus } from "./events.ts";
import type { Invoice, Position, State } from "./state.ts";
import { activeChildren, isHidden, rollup } from "./tree.ts";

export interface InvoiceSums {
  erwartet: number;
  offen: number;
  bezahlt: number;
}

export interface Costs {
  /** Summe der aktuellen Schätzungen, null ohne jede Schätzung. */
  estimate: number | null;
  /** Summe der ersten Schätzungen. */
  original: number | null;
  invoices: InvoiceSums;
  forecast: number;
}

export interface PositionCosts extends Costs {
  /** Rechnungen deutlich über Schätzung × Fortschritt (KO-05), auch bei einer Unterposition. */
  warning: boolean;
}

export const noInvoices = (): InvoiceSums => ({ erwartet: 0, offen: 0, bezahlt: 0 });
export const sumOf = (sums: InvoiceSums): number => sums.erwartet + sums.offen + sums.bezahlt;

export const activeInvoices = (state: State): Invoice[] =>
  [...state.invoices.values()].filter((i) => !i.archived);

export function currentEstimate(state: State, positionId: string): number | null {
  return state.estimates.get(positionId)?.at(-1)?.amountCents ?? null;
}

export const originalEstimate = (state: State, positionId: string): number | null =>
  state.estimates.get(positionId)?.find((e) => e.amountCents !== null)?.amountCents ?? null;

/** Rechnungsanteile je Position. */
export function invoicesByPosition(state: State): Map<string, InvoiceSums> {
  const result = new Map<string, InvoiceSums>();
  for (const invoice of activeInvoices(state)) {
    for (const share of invoice.shares) {
      const sums = result.get(share.positionId) ?? noInvoices();
      sums[invoice.status] += share.amountCents;
      result.set(share.positionId, sums);
    }
  }
  return result;
}

const add = (a: number | null, b: number | null) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

function combine(a: Costs, b: Costs): Costs {
  return {
    estimate: add(a.estimate, b.estimate),
    original: add(a.original, b.original),
    invoices: {
      erwartet: a.invoices.erwartet + b.invoices.erwartet,
      offen: a.invoices.offen + b.invoices.offen,
      bezahlt: a.invoices.bezahlt + b.invoices.bezahlt,
    },
    forecast: a.forecast + b.forecast,
  };
}

const empty = (): Costs => ({ estimate: null, original: null, invoices: noInvoices(), forecast: 0 });

export interface CostTree {
  positions: Map<string, PositionCosts>;
  /** Projektsumme, einschließlich Rechnungen ohne oder mit archivierter Position. */
  total: Costs;
  /** Rechnungsbeträge, die keiner sichtbaren Position zugeordnet sind. */
  unassigned: InvoiceSums;
}

export function costTree(state: State): CostTree {
  const shares = invoicesByPosition(state);
  const positions = new Map<string, PositionCosts>();
  const { percent, minimumCents } = state.costWarning;

  const visit = (position: Position): PositionCosts => {
    const children = activeChildren(state, position.id);
    const invoices = shares.get(position.id) ?? noInvoices();
    const leaf = children.length === 0;
    const estimate = leaf ? currentEstimate(state, position.id) : null;
    const progress = rollup(state, position).progress / 100;
    let result: Costs = {
      estimate,
      original: leaf ? originalEstimate(state, position.id) : null,
      invoices,
      forecast: sumOf(invoices) + Math.round((estimate ?? 0) * (1 - progress)),
    };
    const earned = (estimate ?? 0) * progress;
    const excess = sumOf(invoices) - earned;
    let warning = estimate !== null && excess > (earned * percent) / 100 && excess >= minimumCents;
    for (const child of children) {
      const costs = visit(child);
      result = combine(result, costs);
      warning ||= costs.warning;
    }
    const value = { ...result, warning };
    positions.set(position.id, value);
    return value;
  };

  let total = activeChildren(state, null).map(visit).reduce<Costs>(combine, empty());

  const unassigned = noInvoices();
  for (const invoice of activeInvoices(state)) {
    let rest = invoice.amountCents;
    for (const share of invoice.shares) {
      const position = state.positions.get(share.positionId);
      if (position && !isHidden(state, position)) rest -= share.amountCents;
    }
    unassigned[invoice.status] += rest;
  }
  total = combine(total, { ...empty(), invoices: unassigned, forecast: sumOf(unassigned) });
  return { positions, total, unassigned };
}

export const isOverdue = (invoice: Invoice, today: string): boolean =>
  invoice.status === "offen" && invoice.dueDate !== null && invoice.dueDate < today;

export const invoiceStatusLabels: Record<InvoiceStatus, string> = {
  erwartet: "erwartet",
  offen: "offen",
  bezahlt: "bezahlt",
};
