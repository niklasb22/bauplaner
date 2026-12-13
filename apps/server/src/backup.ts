import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { applyEvent, DomainError, initialState, type StoredEvent, upcastEvent } from "@bauplaner/core";
import yauzl from "yauzl";
import yazl from "yazl";
import { blobRelativePath } from "./blobStore.ts";
import { APP_VERSION } from "./config.ts";
import { exists, fsyncFile } from "./fsUtil.ts";

export const BACKUP_FORMAT = 1;

export interface Manifest {
  format: number;
  appVersion: string;
  createdAt: string;
  eventCount: number;
  lastSeq: number;
  files: Record<string, string>;
}

const BLOB_ENTRY = /^blobs\/sha256\/([0-9a-f]{2})\/(\1[0-9a-f]{62})$/;
const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");

/** Spielt Ereignisse ab und prüft dabei Reihenfolge, Versionen und Lesbarkeit. */
export function replayStrict(events: StoredEvent[]) {
  const state = initialState();
  for (const event of events) {
    if (event.seq <= state.lastSeq) throw new Error(`Reihenfolge verletzt bei Ereignis #${event.seq}`);
    if (event.streamVersion !== (state.streamVersions.get(event.streamId) ?? 0) + 1) {
      throw new Error(`Versionslücke bei Ereignis #${event.seq}`);
    }
    applyEvent(state, upcastEvent(event));
  }
  return state;
}

const fileHashes = (events: StoredEvent[]): string[] => [...replayStrict(events).files.keys()].sort();

/** Erzeugt das ZIP als Datenstrom. `events` legt den gesicherten Stand fest. */
export function createBackupStream(events: StoredEvent[], storeDir: string): Readable {
  const zip = new yazl.ZipFile();
  const jsonl = Buffer.from(events.map((e) => `${JSON.stringify(e)}\n`).join(""), "utf8");
  const files: Record<string, string> = { "events.jsonl": sha256(jsonl) };
  const blobs = fileHashes(events).map((hash) => {
    const name = blobRelativePath(hash);
    const source = path.join(storeDir, name);
    if (!exists(source)) throw new Error(`Datei fehlt im Dateispeicher: ${name}`);
    files[name] = hash;
    return { name, source };
  });
  const manifest: Manifest = {
    format: BACKUP_FORMAT,
    appVersion: APP_VERSION,
    createdAt: new Date().toISOString(),
    eventCount: events.length,
    lastSeq: events.at(-1)?.seq ?? 0,
    files,
  };
  zip.addBuffer(Buffer.from(JSON.stringify(manifest, null, 2)), "manifest.json");
  zip.addBuffer(jsonl, "events.jsonl");
  for (const blob of blobs) zip.addFile(blob.source, blob.name, { compress: false });
  const output = zip.outputStream as Readable;
  zip.on("error", (error: Error) => output.destroy(error));
  zip.end();
  return output;
}

/** Schreibt zuerst in eine Nebendatei, damit nie ein halbes Archiv unter dem Zielnamen liegt. */
export async function writeBackupFile(events: StoredEvent[], storeDir: string, target: string) {
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const partial = `${target}.partial`;
  try {
    await pipeline(createBackupStream(events, storeDir), fs.createWriteStream(partial));
    await fsyncFile(partial);
    await fsp.rename(partial, target);
  } finally {
    await fsp.rm(partial, { force: true });
  }
}

const invalid = (reason: string) => new DomainError("ungueltig", `Backup ungültig: ${reason}`);

/**
 * Liest und prüft ein Backup vollständig. Mit `extractTo` werden die Dateien dorthin entpackt.
 * Wirft bei jeder Abweichung, verändert aber nie bestehende Daten.
 */
export async function readBackup(zipFile: string, extractTo?: string) {
  try {
    let manifest: Manifest | undefined;
    let jsonl: Buffer | undefined;
    const found = new Map<string, string>();
    const zip = await yauzl.openPromise(zipFile);
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName;
      const blob = BLOB_ENTRY.exec(name);
      if (name !== "manifest.json" && name !== "events.jsonl" && !blob) {
        throw invalid(`unerwarteter Eintrag „${name}“`);
      }
      if (found.has(name)) throw invalid(`doppelter Eintrag „${name}“`);
      const stream = await zip.openReadStreamPromise(entry);
      if (blob) {
        const target = extractTo ? path.join(extractTo, name) : undefined;
        if (target) await fsp.mkdir(path.dirname(target), { recursive: true });
        const out = target ? await fsp.open(target, "wx") : undefined;
        const hash = createHash("sha256");
        try {
          for await (const chunk of stream) {
            hash.update(chunk as Buffer);
            await out?.writeFile(chunk as Buffer);
          }
          await out?.sync();
        } finally {
          await out?.close();
        }
        const digest = hash.digest("hex");
        if (digest !== blob[2]) throw invalid(`Prüfsumme falsch: ${name}`);
        found.set(name, digest);
      } else {
        const chunks: Buffer[] = [];
        for await (const chunk of stream) chunks.push(chunk as Buffer);
        const content = Buffer.concat(chunks);
        found.set(name, sha256(content));
        if (name === "manifest.json") manifest = JSON.parse(content.toString("utf8"));
        else jsonl = content;
      }
    }

    if (!manifest || !jsonl) throw invalid("manifest.json oder events.jsonl fehlt");
    if (manifest.format !== BACKUP_FORMAT) throw invalid(`unbekanntes Format ${manifest.format}`);
    for (const [name, hash] of Object.entries(manifest.files)) {
      if (found.get(name) !== hash) throw invalid(`fehlt oder verändert: ${name}`);
    }
    const events: StoredEvent[] = jsonl
      .toString("utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    if (events.length !== manifest.eventCount) throw invalid("Anzahl der Ereignisse passt nicht");
    for (const hash of fileHashes(events)) {
      if (!found.has(blobRelativePath(hash))) throw invalid(`Datei fehlt: ${hash}`);
    }
    return { manifest, events };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw invalid((error as Error).message);
  }
}
