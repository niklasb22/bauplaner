import fs from "node:fs";
import fsp from "node:fs/promises";

export async function fsyncFile(file: string): Promise<void> {
  const handle = await fsp.open(file, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Sichert auch den Verzeichniseintrag. Windows unterstützt das nicht, dort passiert nichts. */
export async function fsyncDir(dir: string): Promise<void> {
  if (process.platform === "win32") return;
  const handle = await fsp.open(dir, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export const exists = (file: string): boolean => fs.existsSync(file);

/** Für Dateinamen geeigneter Zeitstempel (UTC). */
export const timestamp = (date = new Date()): string => date.toISOString().replace(/[:.]/g, "-");
