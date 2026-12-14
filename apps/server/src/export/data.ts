// Sammelt alle Inhalte des Exports in einem Zug, damit sie zum selben Datenstand gehören.
import type {
  ContactInfo,
  CostDashboard,
  DaySummary,
  DiaryDay,
  DocumentDetail,
  DocumentInfo,
  ExportOptions,
  InvoiceInfo,
  MailThread,
  OfferInfo,
  PositionNode,
  ProjectOverview,
  Schedule,
  TaskInfo,
  WikiDetail,
  WikiNode,
} from "@bauplaner/core";
import type { Bauplaner } from "../service.ts";

export function collect(app: Bauplaner, options: ExportOptions) {
  const query = <T>(name: string, input: object = {}) => app.query(name, input) as T;
  const days = query<DaySummary[]>("tagebuch_liste", {
    limit: 2000,
    ...(options.von && { von: options.von }),
    ...(options.bis && { bis: options.bis }),
  });
  // Ganze Verläufe, sobald eine Mail in den Zeitraum fällt.
  const verlaeufe = options.abschnitte.includes("emails")
    ? query<MailThread[]>("mails_lesen").filter((t) =>
        t.mails.some(
          (m) => (!options.von || m.datum >= options.von) && (!options.bis || m.datum <= options.bis),
        ),
      )
    : [];
  const inRange = (datum: string) =>
    (!options.von || datum >= options.von) && (!options.bis || datum <= options.bis);
  // Chats mit den Nachrichten im Zeitraum, älteste zuerst.
  const chats = options.abschnitte.includes("chats")
    ? query<DocumentInfo[]>("dokumente_lesen")
        .filter((d) => d.chat)
        .map((d) => {
          const detail = query<DocumentDetail>("dokument_lesen", { dokument: d.id });
          return { ...detail, nachrichten: detail.nachrichten.filter((m) => inRange(m.datum)) };
        })
        .filter((d) => d.nachrichten.length > 0)
        .sort((a, b) => a.nachrichten[0]!.datum.localeCompare(b.nachrichten[0]!.datum))
    : [];
  const printed = new Set([
    ...verlaeufe.flatMap((t) => t.mails.map((m) => m.dokumentId)),
    ...chats.map((c) => c.id),
  ]);
  return {
    projekt: query<ProjectOverview>("projekt_uebersicht"),
    positionen: query<PositionNode[]>("positionen_lesen"),
    terminplan: query<Schedule>("terminplan_lesen"),
    kosten: query<CostDashboard>("kosten_dashboard"),
    rechnungen: query<InvoiceInfo[]>("rechnungen_lesen"),
    angebote: query<OfferInfo[]>("angebote_lesen"),
    kontakte: query<ContactInfo[]>("kontakte_lesen"),
    verlaeufe,
    chats,
    // Gedruckte Mails und Chats stehen schon in ihren Abschnitten.
    dokumente: options.abschnitte.includes("dokumente")
      ? query<DocumentInfo[]>("dokumente_lesen").filter((d) => !printed.has(d.id))
      : [],
    aufgaben: options.abschnitte.includes("aufgaben") ? query<TaskInfo[]>("aufgaben_lesen") : [],
    // In der Reihenfolge des Baums, jede Seite mit ihrem Pfad.
    wissen: options.abschnitte.includes("wissen") ? wikiPages(app, query<WikiNode[]>("wissen_baum")) : [],
    // Das Tagebuch liest man vom Anfang her.
    tage: options.abschnitte.includes("tagebuch")
      ? days.reverse().map((day) => query<DiaryDay>("tagebuch_lesen", { datum: day.datum }))
      : [],
  };
}

export interface ExportPage {
  id: string;
  titel: string;
  text: string;
  /** Titel der übergeordneten Seiten. */
  pfad: string[];
}

function wikiPages(app: Bauplaner, nodes: WikiNode[], pfad: string[] = []): ExportPage[] {
  return nodes.flatMap((node) => {
    const page = app.query("wissen_lesen", { eintrag: node.id }) as WikiDetail;
    return [
      { id: node.id, titel: node.titel, text: page.text, pfad },
      ...wikiPages(app, node.kinder, [...pfad, node.titel]),
    ];
  });
}

export type ExportData = ReturnType<typeof collect>;

export interface Attachment {
  nummer: number;
  art: "Rechnung" | "Angebot" | "Dokument";
  /** Alles, was auf diese Datei verweist: Rechnung, Angebot, Dokument. */
  ids: string[];
  titel: string;
  hash: string;
}
