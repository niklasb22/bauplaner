import { describe, expect, it } from "vitest";
import { exifDate } from "../src/exif.ts";

type Entry = { tag: number; text?: string; pointer?: boolean };

/** Ein JPEG-Anfang mit EXIF-Block. Zeiger auf das Exif-Verzeichnis werden selbst eingetragen. */
function jpeg(first: Entry[], exif: Entry[] = [], little = true): Uint8Array {
  const tiff: number[] = [];
  const u16 = (n: number) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) =>
    little
      ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]
      : [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const put = (at: number, bytes: number[]) => tiff.splice(at, bytes.length, ...bytes);
  tiff.push(...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8));
  const directory = (entries: Entry[]) => {
    const start = tiff.length;
    tiff.push(...u16(entries.length));
    const slots = entries.map(() => {
      const at = tiff.length;
      tiff.push(...new Array(12).fill(0));
      return at;
    });
    tiff.push(0, 0, 0, 0);
    return { start, slots };
  };
  const one = directory(first);
  const fill = (entries: Entry[], slots: number[]) =>
    entries.forEach((entry, i) => {
      if (entry.pointer) return;
      const text = [...`${entry.text}\0`].map((c) => c.charCodeAt(0));
      put(slots[i]!, [...u16(entry.tag), ...u16(2), ...u32(text.length), ...u32(tiff.length)]);
      tiff.push(...text);
    });
  fill(first, one.slots);
  const pointer = first.findIndex((e) => e.pointer);
  if (pointer >= 0) {
    const two = directory(exif);
    put(one.slots[pointer]!, [...u16(0x8769), ...u16(4), ...u32(1), ...u32(two.start)]);
    fill(exif, two.slots);
  }
  const exifHeader = [..."Exif"].map((c) => c.charCodeAt(0));
  const segment = [...exifHeader, 0, 0, ...tiff];
  const length = segment.length + 2;
  // Ein anderes Segment davor, wie es Kameras schreiben.
  const app0 = [0xff, 0xe0, 0, 4, 0, 0];
  return new Uint8Array([0xff, 0xd8, ...app0, 0xff, 0xe1, length >> 8, length & 255, ...segment, 0xff, 0xda]);
}

describe("EXIF-Aufnahmedatum", () => {
  it("liest DateTimeOriginal, auch in Motorola-Reihenfolge", () => {
    const original = { tag: 0x9003, text: "2026:12:10 09:30:12" };
    const changed = { tag: 0x0132, text: "2026:12:14 20:00:00" };
    expect(exifDate(jpeg([changed, { tag: 0x8769, pointer: true }], [original]))).toBe("2026-12-10");
    expect(exifDate(jpeg([changed, { tag: 0x8769, pointer: true }], [original], false))).toBe("2026-12-10");
  });

  it("nimmt sonst die Digitalisierung oder die letzte Änderung", () => {
    const digitized = { tag: 0x9004, text: "2026:11:02 08:00:00" };
    expect(exifDate(jpeg([{ tag: 0x8769, pointer: true }], [digitized]))).toBe("2026-11-02");
    expect(exifDate(jpeg([{ tag: 0x0132, text: "2026:10:31 17:45:00" }]))).toBe("2026-10-31");
  });

  it("liefert null ohne brauchbares Datum", () => {
    expect(exifDate(jpeg([{ tag: 0x0132, text: "0000:00:00 00:00:00" }]))).toBeNull();
    expect(exifDate(jpeg([{ tag: 0x0132, text: "2026:02:30 10:00:00" }]))).toBeNull();
    expect(exifDate(jpeg([]))).toBeNull();
    // Kein JPEG, nur der Anfang, gar nichts.
    expect(exifDate(new TextEncoder().encode("\x89PNG\r\n"))).toBeNull();
    expect(exifDate(jpeg([{ tag: 0x0132, text: "2026:10:31 17:45:00" }]).slice(0, 30))).toBeNull();
    expect(exifDate(new Uint8Array())).toBeNull();
  });
});
