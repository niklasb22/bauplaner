// Optionen des PDF-Exports (EX-02), gemeinsam für Oberfläche und Server.
import { z } from "zod";

export const exportSections = {
  deckblatt: "Deckblatt",
  inhalt: "Inhaltsverzeichnis",
  positionen: "Positionsliste",
  terminplan: "Terminplan (Gantt)",
  kosten: "Kostenübersicht",
  tagebuch: "Bautagebuch",
  aufgaben: "Aufgabenliste",
  rechnungen: "Rechnungsliste",
  angebote: "Angebotsliste",
  dokumente: "Dokumente und Pläne",
  emails: "E-Mail-Verläufe",
  chats: "WhatsApp-Chats",
  wissen: "Wissensdatenbank",
  kontakte: "Kontaktliste",
} as const;

export type ExportSection = keyof typeof exportSections;

export const exportOptions = z
  .object({
    abschnitte: z.array(z.enum(Object.keys(exportSections) as [ExportSection, ...ExportSection[]])),
    von: z.iso.date().nullable().default(null),
    bis: z.iso.date().nullable().default(null),
    rechnungsPdfs: z.boolean().default(false),
    angebotsPdfs: z.boolean().default(false),
    dokumentPdfs: z.boolean().default(false),
    mailsFormatiert: z.boolean().default(true),
    bilder: z.enum(["voll", "reduziert"]).default("reduziert"),
  })
  .strict();

export type ExportOptions = z.infer<typeof exportOptions>;

export const defaultExportOptions: ExportOptions = {
  abschnitte: Object.keys(exportSections) as ExportSection[],
  von: null,
  bis: null,
  rechnungsPdfs: true,
  angebotsPdfs: false,
  dokumentPdfs: true,
  mailsFormatiert: true,
  bilder: "reduziert",
};

export interface ExportJob {
  id: string;
  status: "laeuft" | "fertig" | "fehler";
  /** Prozent */
  fortschritt: number;
  schritt: string;
  warnungen: string[];
  fehler: string | null;
}
