// Aufnahmetag eines Fotos aus den EXIF-Daten einer JPEG-Datei.

/** So viel vom Anfang der Datei genügt: Die EXIF-Daten stehen vor dem Bild. */
export const EXIF_HEAD = 256 * 1024;

const DATE_TIME = 0x0132;
const EXIF_IFD = 0x8769;
const DATE_TIME_ORIGINAL = 0x9003;
const DATE_TIME_DIGITIZED = 0x9004;

/**
 * Der Tag, an dem das Foto aufgenommen wurde, als JJJJ-MM-TT, oder null. Die Kamera speichert ihre
 * Ortszeit, das ist der Tag auf der Baustelle. Erwartet den Anfang der Datei (siehe EXIF_HEAD).
 */
export function exifDate(bytes: Uint8Array): string | null {
  try {
    const tiff = exifSegment(bytes);
    return tiff ? captureDate(tiff) : null;
  } catch {
    // Abgeschnittene oder kaputte Daten: kein Datum.
    return null;
  }
}

/** Der TIFF-Block aus dem APP1-Segment „Exif“. */
function exifSegment(bytes: Uint8Array): DataView | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0) !== 0xffd8) return null;
  let at = 2;
  while (at + 4 <= view.byteLength) {
    if (view.getUint8(at) !== 0xff) return null;
    const marker = view.getUint8(at + 1);
    // Füllbytes zwischen Segmenten.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Ab den Bilddaten kommen keine Metadaten mehr.
    if (marker === 0xda || marker === 0xd9) return null;
    const length = view.getUint16(at + 2);
    const start = at + 4;
    if (marker === 0xe1 && ascii(view, start, 6) === "Exif\0\0") {
      const end = Math.min(start + length - 2, view.byteLength);
      return new DataView(view.buffer, view.byteOffset + start + 6, end - start - 6);
    }
    at = start + length - 2;
  }
  return null;
}

function captureDate(tiff: DataView): string | null {
  const order = ascii(tiff, 0, 2);
  if (order !== "II" && order !== "MM") return null;
  const little = order === "II";
  const u16 = (at: number) => tiff.getUint16(at, little);
  const u32 = (at: number) => tiff.getUint32(at, little);
  if (u16(2) !== 42) return null;

  /** Die Einträge eines Verzeichnisses: Kennung und Stelle des Werts. */
  const entries = (offset: number) => {
    const found = new Map<number, number>();
    const count = u16(offset);
    for (let i = 0; i < count; i++) {
      const entry = offset + 2 + i * 12;
      const tag = u16(entry);
      const type = u16(entry + 2);
      const length = u32(entry + 4);
      // ASCII-Texte über vier Zeichen stehen an anderer Stelle, der Eintrag nennt sie.
      const value = type === 2 && length > 4 ? u32(entry + 8) : entry + 8;
      found.set(tag, tag === EXIF_IFD ? u32(entry + 8) : value);
    }
    return found;
  };

  const first = entries(u32(4));
  const exif = first.has(EXIF_IFD) ? entries(first.get(EXIF_IFD)!) : new Map<number, number>();
  for (const at of [exif.get(DATE_TIME_ORIGINAL), exif.get(DATE_TIME_DIGITIZED), first.get(DATE_TIME)]) {
    const date = at === undefined ? null : parseDate(ascii(tiff, at, 10));
    if (date) return date;
  }
  return null;
}

/** „2026:12:10“ wird „2026-12-10“; leere Angaben wie „0000:00:00“ gelten nicht. */
function parseDate(text: string): string | null {
  const match = /^(\d{4})[:-](\d{2})[:-](\d{2})$/.exec(text);
  if (!match) return null;
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1990 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function ascii(view: DataView, at: number, length: number): string {
  let text = "";
  for (let i = 0; i < length && at + i < view.byteLength; i++) {
    text += String.fromCharCode(view.getUint8(at + i));
  }
  return text;
}
