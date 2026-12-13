// Speicherbedarf des Datenverzeichnisses, nach Bestandteilen.
import fsp from "node:fs/promises";
import path from "node:path";
import type { FileInfo, StorageUsage } from "@bauplaner/core";

/** Alle Dateien unterhalb eines Verzeichnisses mit ihrer Größe. */
async function filesIn(dir: string): Promise<{ name: string; size: number }[]> {
  // Fehlende Verzeichnisse und eben gelöschte Dateien zählen schlicht nicht.
  const entries = await fsp.readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  const files = await Promise.all(
    entries
      .filter((e) => e.isFile())
      .map(async (e) => {
        const stat = await fsp.stat(path.join(e.parentPath, e.name)).catch(() => null);
        return stat && { name: e.name, size: stat.size };
      }),
  );
  return files.filter((f) => f !== null);
}

const kind = (mimeType = "") =>
  mimeType.startsWith("image/")
    ? "Bilder"
    : mimeType === "application/pdf"
      ? "PDF-Dateien"
      : mimeType === "message/rfc822"
        ? "E-Mails"
        : "Weitere Dateien";

export async function storageUsage(dataDir: string, files: Map<string, FileInfo>): Promise<StorageUsage[]> {
  const store = path.join(dataDir, "store");
  const usage = (komponente: string, found: { size: number }[]): StorageUsage => ({
    komponente,
    dateien: found.length,
    bytes: found.reduce((sum, f) => sum + f.size, 0),
  });
  const directory = async (komponente: string, name: string) =>
    usage(komponente, await filesIn(path.join(dataDir, name)));

  const blobs = await filesIn(path.join(store, "blobs"));
  const database = (await filesIn(store)).filter((f) => f.name.startsWith("events.db"));
  return [
    usage("Datenbank (Änderungsprotokoll)", database),
    ...["Bilder", "PDF-Dateien", "E-Mails", "Weitere Dateien"].map((komponente) =>
      usage(
        komponente,
        // Dateien heißen wie ihre Prüfsumme.
        blobs.filter((f) => kind(files.get(f.name)?.mimeType) === komponente),
      ),
    ),
    await directory("Vorschaubilder", "cache"),
    await directory("Automatische Backups", "backups"),
    await directory("Sicherungen vor Wiederherstellungen", "pre-restore"),
    await directory("PDF-Export und Zwischendateien", "tmp"),
  ];
}
