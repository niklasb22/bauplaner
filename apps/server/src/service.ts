import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  applyEvent,
  berlinDate,
  commands,
  countEntries,
  DomainError,
  documentsWithFile,
  type EventSource,
  eventDefinitions,
  type Location,
  looksLikeChat,
  MAX_CHAT,
  type NewEvent,
  parseWhatsAppChat,
  queries,
  replay,
  type SearchHit,
  type State,
  type Statistics,
  type StoredEvent,
  upcastEvent,
  type WeatherData,
} from "@bauplaner/core";
import { v7 as uuidv7 } from "uuid";
import { z } from "zod";
import { createBackupStream, readBackup, writeBackupFile } from "./backup.ts";
import { BlobStore } from "./blobStore.ts";
import { EventStore } from "./eventStore.ts";
import { exists, timestamp } from "./fsUtil.ts";
import { ReadWriteLock } from "./lock.ts";
import { looksLikeMail, MAX_MAIL, mailHeaders } from "./mail.ts";
import { SearchIndex } from "./search.ts";
import { storageUsage } from "./statistics.ts";

export interface Origin {
  source: EventSource;
  client?: string;
}

export interface FileUpload {
  stream: Readable;
  name: string;
  mimeType: string;
  /** Wird nach dem Lesen geprüft, z. B. ob das Größenlimit überschritten wurde. */
  isTruncated?: () => boolean;
}

const AUTO_BACKUP = /^backup-.*\.zip$/;

/** Die eine Stelle, an der Daten gelesen und geändert werden. REST und MCP nutzen nur diese Klasse. */
export class Bauplaner {
  private store!: EventStore;
  private state!: State;
  private blobs!: BlobStore;
  private readonly lock = new ReadWriteLock();
  private readonly listeners = new Set<(seq: number) => void>();
  private searchIndex!: SearchIndex;
  private readonly storeDir: string;
  private readonly replacedDir: string;
  private readonly tmpDir: string;
  private readonly preRestoreDir: string;
  readonly backupDir: string;

  private constructor(
    readonly dataDir: string,
    private readonly now?: () => Date,
  ) {
    this.storeDir = path.join(dataDir, "store");
    this.replacedDir = path.join(dataDir, "store.replaced");
    this.tmpDir = path.join(dataDir, "tmp");
    this.backupDir = path.join(dataDir, "backups");
    this.preRestoreDir = path.join(dataDir, "pre-restore");
  }

  static async open(dataDir: string, now?: () => Date): Promise<Bauplaner> {
    const app = new Bauplaner(dataDir, now);
    // Eine zwischen den beiden Umbenennungen abgebrochene Wiederherstellung zurücknehmen.
    if (!exists(app.storeDir) && exists(app.replacedDir)) await fsp.rename(app.replacedDir, app.storeDir);
    else await fsp.rm(app.replacedDir, { recursive: true, force: true });
    await fsp.rm(app.tmpDir, { recursive: true, force: true });
    await fsp.mkdir(app.tmpDir, { recursive: true });
    await fsp.mkdir(app.storeDir, { recursive: true });
    app.openStore();
    app.searchIndex = new SearchIndex(app);
    return app;
  }

  /** Der aktuelle Zustand, nur lesen. */
  currentState(): State {
    return this.state;
  }

  /** Volltextsuche über alles, auch über den Text von PDFs und E-Mails. */
  search(query: string): Promise<SearchHit[]> {
    this.assertAvailable();
    return this.searchIndex.search(query);
  }

  private openStore(): void {
    this.store = new EventStore(path.join(this.storeDir, "events.db"), this.now);
    this.state = replay(this.store.readAll());
    this.blobs = new BlobStore(this.storeDir, this.tmpDir);
  }

  close(): void {
    this.store.close();
  }

  onChange(listener: (seq: number) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener(this.state.lastSeq);
  }

  private assertAvailable(): void {
    if (this.lock.exclusiveActive) {
      throw new DomainError(
        "konflikt",
        "Gerade läuft eine Wiederherstellung. Bitte gleich erneut versuchen.",
      );
    }
  }

  execute(name: string, rawInput: unknown, origin: Origin) {
    this.assertAvailable();
    const command = commands.find((c) => c.name === name);
    if (!command) throw new DomainError("nicht_gefunden", `Unbekannter Befehl „${name}“`);
    const input = parseInput(command.input, rawInput);
    const written = this.write(command.handle(this.state, input, { newId: uuidv7 }), origin);
    // Bei neuen Objekten braucht der Aufrufer die ID, z. B. für den nächsten Befehl.
    const id = /^(?:position|contact|note|field|offer|invoice|document|page|task|loan)-(.+)$/.exec(
      written[0]?.streamId ?? "",
    )?.[1];
    return { geaendert: written.length > 0, standSeq: this.state.lastSeq, ...(id && { id }) };
  }

  query(name: string, rawInput: unknown): unknown {
    this.assertAvailable();
    const query = queries.find((q) => q.name === name);
    if (!query) throw new DomainError("nicht_gefunden", `Unbekannte Abfrage „${name}“`);
    const input = parseInput(query.input, rawInput);
    const { standSeq, standDatum } = input as { standSeq?: number; standDatum?: string };
    if (!query.historic || (standSeq === undefined && standDatum === undefined)) {
      return query.run({ state: this.state, events: () => this.store.readAll() }, input);
    }
    const past = this.eventsUntil(standSeq, standDatum);
    return query.run({ state: replay(past), events: () => past }, input);
  }

  /** Ereignisse bis zu einem früheren Stand. Sie werden nur gelesen, nie verändert. */
  private eventsUntil(seq: number | undefined, date: string | undefined): StoredEvent[] {
    // „sv-SE“ formatiert als JJJJ-MM-TT.
    const berlinDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" });
    return this.store
      .readAll()
      .filter(
        (e) =>
          (seq === undefined || e.seq <= seq) &&
          (date === undefined || berlinDate.format(new Date(e.recordedAt)) <= date),
      );
  }

  private write(events: NewEvent[], origin: Origin): StoredEvent[] {
    if (events.length === 0) return [];
    const inputs = events.map((event) => {
      const definition = eventDefinitions[event.type];
      return {
        id: uuidv7(),
        streamId: event.streamId,
        type: event.type,
        schemaVersion: definition.version,
        // Vor dem Speichern prüfen: Ein unlesbares Ereignis darf nie ins Protokoll gelangen.
        data: definition.schema.parse(event.data),
        expectedVersion: event.expectedVersion,
      };
    });
    const written = this.store.append(inputs, { ...origin, correlationId: randomUUID() });
    for (const stored of written) applyEvent(this.state, upcastEvent(stored));
    this.notify();
    return written;
  }

  async addFile(upload: FileUpload, origin: Origin) {
    this.assertAvailable();
    return this.lock.shared(async () => {
      const { hash, size } = await this.blobs.put(upload.stream);
      // Eine abgeschnittene Datei bleibt ungenutzt liegen, es entsteht kein Verweis darauf.
      if (upload.isTruncated?.()) throw new DomainError("ungueltig", "Die Datei ist zu groß.");
      if (!this.state.files.has(hash)) {
        const data = { hash, size, name: upload.name, mimeType: upload.mimeType };
        this.write([{ streamId: `file-${hash}`, type: "FileStored", data }], origin);
      }
      if (!this.state.mails.has(hash) && size <= MAX_MAIL && looksLikeMail(upload.name, upload.mimeType)) {
        const headers = await mailHeaders(this.blobs.path(hash));
        const data = headers && { hash, ...headers };
        if (data) this.write([{ streamId: `file-${hash}`, type: "MailParsed", data }], origin);
      }
      if (!this.state.chats.has(hash) && size <= MAX_CHAT && looksLikeChat(upload.name, upload.mimeType)) {
        const chat = parseWhatsAppChat(await fsp.readFile(this.blobs.path(hash), "utf8"));
        if (chat)
          this.write([{ streamId: `file-${hash}`, type: "ChatParsed", data: { hash, ...chat } }], origin);
      }
      const mail = this.state.mails.get(hash);
      const chat = this.state.chats.get(hash);
      return {
        ...this.state.files.get(hash)!,
        ...(mail && { mail: { subject: mail.subject } }),
        ...(chat && { chat: { titel: chat.title } }),
        // Derselbe Inhalt unter anderem Namen ist dieselbe Datei; die Oberfläche fragt dann nach.
        dokumente: documentsWithFile(this.state, hash),
      };
    });
  }

  /** Führt eine längere Leseaktion aus, während der keine Wiederherstellung beginnt. */
  whileReading<T>(task: () => Promise<T>): Promise<T> {
    this.assertAvailable();
    return this.lock.shared(task);
  }

  /** Zahlen zum aktuellen Stand und der belegte Speicher. */
  statistics(): Promise<Statistics> {
    return this.whileReading(async () => ({
      eintraege: countEntries(this.state),
      aenderungen: this.state.lastSeq,
      speicher: await storageUsage(this.dataDir, this.state.files),
    }));
  }

  getFile(hash: string) {
    this.assertAvailable();
    const info = this.state.files.get(hash);
    if (!info) throw new DomainError("nicht_gefunden", "Datei nicht gefunden");
    return { info, path: this.blobs.path(hash) };
  }

  location(): Location | null {
    return this.state.project.location;
  }

  /** Tageseinträge, deren Wetter fehlt oder nur vorläufig ist. */
  weatherDue(today = berlinDate()): { date: string; location: Location }[] {
    const location = this.state.project.location;
    if (!location || this.lock.exclusiveActive) return [];
    return [...this.state.diary.values()]
      .filter((entry) => {
        if (entry.archived || entry.date > today) return false;
        const weather = this.state.weather.get(entry.date);
        // Vorläufige Werte werden erst ab dem Folgetag einmalig durch Messwerte ersetzt.
        return !weather || (weather.provisional && !weather.manual && entry.date < today);
      })
      .map((entry) => ({ date: entry.date, location }));
  }

  async recordWeather(date: string, weather: WeatherData, origin: Origin): Promise<void> {
    this.assertAvailable();
    await this.lock.shared(async () => {
      const data = { date, ...weather, provisional: date >= berlinDate(), manual: false };
      const old = this.state.weather.get(date);
      if (old && JSON.stringify({ date, ...old }) === JSON.stringify(data)) return;
      this.write([{ streamId: `weather-${date}`, type: "WeatherRecorded", data }], origin);
    });
  }

  /** Stream für den Download. Die Sperre bleibt bestehen, bis der Stream fertig ist. */
  backupStream(): Promise<Readable> {
    this.assertAvailable();
    return new Promise((resolve, reject) => {
      this.lock
        .shared(async () => {
          const stream = createBackupStream(this.store.readAll(), this.storeDir);
          const closed = new Promise<void>((done) => stream.once("close", done));
          resolve(stream);
          await closed;
        })
        .catch(reject);
    });
  }

  /** Tägliches Backup mit Rotation. Entfernt werden nur automatisch erzeugte Backups. */
  async autoBackup(keep: number): Promise<string> {
    return this.lock.shared(async () => {
      const target = path.join(this.backupDir, `backup-${timestamp()}.zip`);
      await writeBackupFile(this.store.readAll(), this.storeDir, target);
      const backups = (await fsp.readdir(this.backupDir)).filter((f) => AUTO_BACKUP.test(f)).sort();
      for (const old of backups.slice(0, Math.max(0, backups.length - keep))) {
        await fsp.rm(path.join(this.backupDir, old));
      }
      return target;
    });
  }

  /** Zeitpunkt des jüngsten automatischen Backups oder null. */
  async lastAutoBackup(): Promise<Date | null> {
    const names = exists(this.backupDir) ? await fsp.readdir(this.backupDir) : [];
    const newest = names
      .filter((f) => AUTO_BACKUP.test(f))
      .sort()
      .at(-1);
    return newest ? (await fsp.stat(path.join(this.backupDir, newest))).mtime : null;
  }

  /** Schreibt einen Datenstrom in eine Zwischendatei. Der Aufrufer löscht sie wieder. */
  async saveTemp(source: Readable): Promise<string> {
    const target = path.join(this.tmpDir, `upload-${randomUUID()}`);
    await pipeline(source, createWriteStream(target, { flags: "wx" }));
    return target;
  }

  /** Ersetzt den Datenstand durch den eines Backups. `zipFile` wird danach gelöscht. */
  async restore(zipFile: string) {
    this.assertAvailable();
    return this.lock.exclusive(async () => {
      const staging = path.join(this.tmpDir, `restore-${randomUUID()}`);
      try {
        // 1. Vollständig prüfen und daneben aufbauen. Bis hierhin bleibt alles unberührt.
        await fsp.mkdir(staging, { recursive: true });
        const { events } = await readBackup(zipFile, staging);
        const fresh = new EventStore(path.join(staging, "events.db"));
        try {
          fresh.import(events);
        } finally {
          fresh.close();
        }
        // 2. Aktuellen Stand sichern und die Sicherung gegenlesen.
        const safety = path.join(this.preRestoreDir, `vor-wiederherstellung-${timestamp()}.zip`);
        await writeBackupFile(this.store.readAll(), this.storeDir, safety);
        await readBackup(safety);
        // 3. Verzeichnisse tauschen.
        this.store.close();
        try {
          await fsp.rename(this.storeDir, this.replacedDir);
          await fsp.rename(staging, this.storeDir);
          this.openStore();
        } catch (error) {
          if (exists(this.replacedDir)) {
            await fsp.rm(this.storeDir, { recursive: true, force: true });
            await fsp.rename(this.replacedDir, this.storeDir);
          }
          this.openStore();
          throw error;
        }
        await fsp.rm(this.replacedDir, { recursive: true, force: true });
        this.notify();
        return { ereignisse: events.length, sicherung: path.basename(safety) };
      } finally {
        await fsp.rm(staging, { recursive: true, force: true });
        await fsp.rm(zipFile, { force: true });
      }
    });
  }
}

function parseInput(schema: z.ZodObject, input: unknown) {
  const parsed = schema.strict().safeParse(input ?? {});
  if (!parsed.success) {
    throw new DomainError("ungueltig", `Ungültige Eingabe: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
