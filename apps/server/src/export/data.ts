// Sammelt alle Inhalte des Exports in einem Zug, damit sie zum selben Datenstand gehören.
import type {
  ContactInfo,
  CostDashboard,
  DaySummary,
  DiaryDay,
  ExportOptions,
  InvoiceInfo,
  OfferInfo,
  PositionNode,
  ProjectOverview,
  Schedule,
} from "@bauplaner/core";
import type { Bauplaner } from "../service.ts";

export function collect(app: Bauplaner, options: ExportOptions) {
  const query = <T>(name: string, input: object = {}) => app.query(name, input) as T;
  const days = query<DaySummary[]>("tagebuch_liste", {
    limit: 2000,
    ...(options.von && { von: options.von }),
    ...(options.bis && { bis: options.bis }),
  });
  return {
    projekt: query<ProjectOverview>("projekt_uebersicht"),
    positionen: query<PositionNode[]>("positionen_lesen"),
    terminplan: query<Schedule>("terminplan_lesen"),
    kosten: query<CostDashboard>("kosten_dashboard"),
    rechnungen: query<InvoiceInfo[]>("rechnungen_lesen"),
    angebote: query<OfferInfo[]>("angebote_lesen"),
    kontakte: query<ContactInfo[]>("kontakte_lesen"),
    // Das Tagebuch liest man vom Anfang her.
    tage: options.abschnitte.includes("tagebuch")
      ? days.reverse().map((day) => query<DiaryDay>("tagebuch_lesen", { datum: day.datum }))
      : [],
  };
}

export type ExportData = ReturnType<typeof collect>;

export interface Attachment {
  nummer: number;
  art: "Rechnung" | "Angebot";
  /** ID der Rechnung oder des Angebots */
  id: string;
  titel: string;
  hash: string;
}
