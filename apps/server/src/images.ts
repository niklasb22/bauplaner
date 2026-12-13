import { randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { DomainError, type FileInfo } from "@bauplaner/core";
import sharp from "sharp";
import { exists } from "./fsUtil.ts";
import type { Bauplaner, Origin } from "./service.ts";

export type ImageMode = "original" | "verkleinert";
export const THUMBNAIL_WIDTHS = [400, 1200] as const;
export type ThumbnailWidth = (typeof THUMBNAIL_WIDTHS)[number];

const MAX_EDGE = 2560;
const TYPES: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heif: "image/heic",
};

/** Prüft, dass es wirklich ein Bild ist, und speichert es im Original oder verkleinert. */
export async function saveImage(
  app: Bauplaner,
  upload: { source: Readable; name: string; isTruncated?: () => boolean },
  mode: ImageMode,
  origin: Origin,
): Promise<FileInfo> {
  const original = await app.saveTemp(upload.source);
  const resized = `${original}.jpg`;
  try {
    if (upload.isTruncated?.()) throw new DomainError("ungueltig", "Die Datei ist zu groß.");
    const meta = await sharp(original)
      .metadata()
      .catch(() => undefined);
    const mimeType = TYPES[meta?.format ?? ""];
    if (!meta || !mimeType)
      throw new DomainError("ungueltig", `„${upload.name}“ ist kein unterstütztes Bild.`);

    let file = original;
    let name = upload.name;
    let type = mimeType;
    // Animierte GIFs und HEIC bleiben im Original: Sie lassen sich hier nicht verlustfrei umwandeln.
    const shrinkable = mimeType !== "image/gif" && mimeType !== "image/heic";
    if (mode === "verkleinert" && shrinkable && Math.max(meta.width ?? 0, meta.height ?? 0) > MAX_EDGE) {
      await sharp(original)
        .rotate()
        .resize(MAX_EDGE, MAX_EDGE, { fit: "inside" })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 85 })
        .toFile(resized);
      file = resized;
      name = `${path.parse(upload.name).name}.jpg`;
      type = "image/jpeg";
    }
    return await app.addFile({ stream: fs.createReadStream(file), name, mimeType: type }, origin);
  } finally {
    await fsp.rm(original, { force: true });
    await fsp.rm(resized, { force: true });
  }
}

/**
 * Vorschaubild, bei Bedarf erzeugt und zwischengespeichert. Der Zwischenspeicher gehört nicht zum
 * Datenbestand und lässt sich jederzeit löschen. Liefert null, wenn das Format nicht darstellbar ist.
 */
export async function thumbnail(app: Bauplaner, hash: string, width: ThumbnailWidth): Promise<string | null> {
  const { info, path: source } = app.getFile(hash);
  if (!info.mimeType.startsWith("image/")) return null;
  const target = path.join(app.dataDir, "cache", `${hash}-${width}.jpg`);
  if (exists(target)) return target;
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const partial = `${target}.${randomUUID()}.partial`;
  try {
    await sharp(source)
      .rotate()
      .resize(width, width, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 80 })
      .toFile(partial);
    await fsp.rename(partial, target);
    return target;
  } catch (error) {
    console.warn(`Keine Vorschau für ${info.name}:`, (error as Error).message);
    return null;
  } finally {
    await fsp.rm(partial, { force: true });
  }
}
