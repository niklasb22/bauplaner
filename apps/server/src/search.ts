// Volltextsuche über alles: was die Ansichten zeigen, dazu der Text von PDFs, E-Mails und Textdateien.
import fsp from "node:fs/promises";
import path from "node:path";
import {
  foldTerm,
  markTerms,
  type SearchEntry,
  type SearchHit,
  type State,
  searchEntries,
  searchExcerpt,
} from "@bauplaner/core";
import MiniSearch, { type Query, type SearchResult } from "minisearch";
import { extractText, getDocumentProxy } from "unpdf";
import { looksLikeMail, MAX_MAIL, mailText, parseMail } from "./mail.ts";

/** Größere Dateien werden nicht gelesen, längere Texte gekürzt. */
const MAX_FILE = 100 * 1024 * 1024;
const MAX_TEXT = 200_000;
/** So lange wartet eine Suche höchstens auf Dateien, deren Text noch gelesen wird. */
const WAIT_MS = 3000;

type Indexed = SearchEntry & { inhalt: string; teile: string };

const MAIN = ["titel", "untertitel", "text", "inhalt"];
/** Tippfehler: ab vier Buchstaben einer, ab sieben zwei. */
/** „Daemmung“ auch als „Dämmung“: Umlaute sind im Index ohne Punkte. */
const spellings = (word: string) => {
  const plain = word.replace(/([aou])e/gi, "$1");
  return plain === word ? [word] : [word, plain];
};
const fuzzy = (term: string) => (term.length < 4 ? false : term.length < 7 ? 1 : 2);

interface Source {
  dataDir: string;
  currentState(): State;
  getFile(hash: string): { info: { name: string; mimeType: string; size: number }; path: string };
  onChange(listener: (seq: number) => void): () => void;
}

/** Lesbarer Text einer Datei, leer, wenn sie keinen hat. */
async function fileText(file: string, name: string, mimeType: string, size: number): Promise<string> {
  if (size > MAX_FILE) return "";
  if (mimeType === "application/pdf") {
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(await fsp.readFile(file))), {
      mergePages: true,
    });
    return text;
  }
  if (looksLikeMail(name, mimeType) && size <= MAX_MAIL) return mailText(await parseMail(file));
  if (mimeType.startsWith("text/")) return fsp.readFile(file, "utf8");
  return "";
}

export class SearchIndex {
  private index: MiniSearch<Indexed> | null = null;
  private entries = new Map<string, Indexed>();
  private builtFor = -1;
  private stale = false;
  private readonly texts = new Map<string, string>();
  private readonly pending = new Set<string>();
  private queue: Promise<void> = Promise.resolve();
  private readonly cacheDir: string;

  constructor(private readonly source: Source) {
    // Der Zwischenspeicher gehört nicht zum Backup, er entsteht bei Bedarf neu.
    this.cacheDir = path.join(source.dataDir, "cache", "text");
    source.onChange(() => this.readMissing());
    this.readMissing();
  }

  /** Liest im Hintergrund den Text neuer Dateien. */
  private readMissing(): void {
    for (const entry of searchEntries(this.source.currentState())) {
      const hash = entry.datei;
      if (!hash || this.texts.has(hash) || this.pending.has(hash)) continue;
      this.pending.add(hash);
      this.queue = this.queue.then(() => this.read(hash));
    }
  }

  private async read(hash: string): Promise<void> {
    const cached = path.join(this.cacheDir, `${hash}.txt`);
    let text: string;
    try {
      text = await fsp.readFile(cached, "utf8");
    } catch {
      try {
        const { info, path: file } = this.source.getFile(hash);
        text = (await fileText(file, info.name, info.mimeType, info.size)).slice(0, MAX_TEXT);
      } catch {
        // Beschädigt, verschlüsselt oder nicht mehr da: ohne Inhalt suchbar.
        text = "";
      }
      try {
        await fsp.mkdir(this.cacheDir, { recursive: true });
        await fsp.writeFile(cached, text);
      } catch {
        // Ohne Zwischenspeicher wird beim nächsten Start neu gelesen.
      }
    }
    this.texts.set(hash, text);
    this.pending.delete(hash);
    this.stale = true;
  }

  private build(state: State): MiniSearch<Indexed> {
    const index = new MiniSearch<Indexed>({
      idField: "key",
      fields: [...MAIN, "teile"],
      processTerm: (term, field) => {
        const folded = foldTerm(term);
        if (!folded) return null;
        if (field !== "teile") return folded;
        // Zusammengesetzte Wörter auch über ihre hinteren Teile: „Dämmung“ findet „Dachdämmung“.
        // Nur für die eigenen Texte, bei Dateiinhalten würde der Index zu groß.
        const tails = [];
        for (let i = 3; i <= folded.length - 4; i++) tails.push(folded.slice(i));
        return tails.length > 0 ? tails : null;
      },
      searchOptions: { processTerm: (term) => foldTerm(term) || null },
    });
    this.entries = new Map(
      searchEntries(state).map((e) => [
        e.key,
        {
          ...e,
          inhalt: e.datei ? (this.texts.get(e.datei) ?? "") : "",
          teile: `${e.titel}\n${e.untertitel}\n${e.text}`,
        },
      ]),
    );
    index.addAll([...this.entries.values()]);
    this.builtFor = state.lastSeq;
    this.stale = false;
    return index;
  }

  async search(query: string, limit = 40): Promise<SearchHit[]> {
    const text = query.trim();
    if (text.length < 2) return [];
    if (this.pending.size > 0) {
      await Promise.race([this.queue, new Promise((resolve) => setTimeout(resolve, WAIT_MS))]);
    }
    const state = this.source.currentState();
    if (!this.index || this.stale || this.builtFor !== state.lastSeq) this.index = this.build(state);
    // Jedes Wort passt mit Tippfehlern und als Wortanfang, oder genau als hinterer Teil eines Worts.
    const words = text.split(/[\s\p{P}]+/u).filter(Boolean);
    const each = words.map(
      (word): Query => ({
        combineWith: "OR" as const,
        queries: [
          {
            queries: spellings(word),
            fields: MAIN,
            prefix: true,
            fuzzy,
            boost: { titel: 4, untertitel: 1.5, text: 1, inhalt: 0.6 },
          },
          { queries: spellings(word), fields: ["teile"], prefix: true, boost: { teile: 0.5 } },
        ],
      }),
    );
    // Erst alle Wörter verlangen, sonst genügt eins.
    let results = this.index.search({ combineWith: "AND", queries: each });
    if (results.length === 0) results = this.index.search({ combineWith: "OR", queries: each });
    return results.slice(0, limit).map((result) => this.hit(result));
  }

  private hit(result: SearchResult): SearchHit {
    const entry = this.entries.get(result.id as string)!;
    const terms = result.terms;
    const fields = new Set(Object.values(result.match).flat());
    // Der Auszug zeigt die Stelle im Text, sonst im Dateiinhalt.
    const source = fields.has("text") || !fields.has("inhalt") ? entry.text || entry.inhalt : entry.inhalt;
    return {
      art: entry.art,
      id: entry.id,
      titel: markTerms(entry.titel, terms),
      untertitel: entry.untertitel,
      auszug: searchExcerpt(source, terms),
      datum: entry.datum,
      anker: entry.anker,
    };
  }
}
