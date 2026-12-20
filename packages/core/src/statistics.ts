import { allTasks } from "./paymentTasks.ts";
// Zahlen zum Datenbestand. Den Speicherbedarf misst der Server.
import type { State } from "./state.ts";
import { isHidden } from "./tree.ts";
import { wikiHidden } from "./wiki.ts";

export interface EntryCount {
  bereich: string;
  anzahl: number;
  archiviert: number;
}

export interface StorageUsage {
  komponente: string;
  dateien: number;
  bytes: number;
}

export interface Statistics {
  eintraege: EntryCount[];
  /** Gespeicherte Änderungen (Ereignisse). */
  aenderungen: number;
  speicher: StorageUsage[];
}

export function countEntries(state: State): EntryCount[] {
  const count = <T>(bereich: string, items: Iterable<T>, archived: (item: T) => boolean): EntryCount => {
    const all = [...items];
    const archiviert = all.filter(archived).length;
    return { bereich, anzahl: all.length - archiviert, archiviert };
  };
  const flag = (item: { archived: boolean }) => item.archived;
  const documents = [...state.documents.values()];
  const isMail = (d: { fileHash: string }) => state.mails.has(d.fileHash);
  return [
    count("Positionen", state.positions.values(), (p) => isHidden(state, p)),
    count("Tagebucheinträge", state.diary.values(), flag),
    count("Gesprächsnotizen", state.notes.values(), flag),
    count("Aufgaben", allTasks(state), flag),
    count(
      "Dokumente und Pläne",
      documents.filter((d) => !isMail(d)),
      flag,
    ),
    count("E-Mails", documents.filter(isMail), flag),
    count("Rechnungen", state.invoices.values(), flag),
    count("Kredite und Angebote", state.loans.values(), (l) => l.archiviert),
    count("Angebote", state.offers.values(), flag),
    count("Kontakte", state.contacts.values(), flag),
    count("Wissenseinträge", state.pages.values(), (p) => wikiHidden(state, p)),
  ];
}
