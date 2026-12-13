// Erfundene Fotos und Dokumente für die Demo, zur Laufzeit erzeugt.
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import sharp from "sharp";

export type Stage = "grube" | "platte" | "waende" | "dachstuhl" | "dach";

const HOUSE: Record<Stage, string> = {
  grube: `<path d="M120 440 L200 540 H600 L680 440 Z" fill="#8a6642"/><rect x="640" y="330" width="90" height="60" fill="#e8a81c"/><path d="M660 340 L540 300 L500 400" stroke="#e8a81c" stroke-width="18" fill="none"/><path d="M470 390 h60 l-10 40 h-40 z" fill="#555"/>`,
  platte: `<rect x="160" y="430" width="480" height="40" fill="#b9b9b9"/><g stroke="#8c8c8c" stroke-width="3">${Array.from({ length: 12 }, (_, i) => `<line x1="${180 + i * 40}" y1="400" x2="${180 + i * 40}" y2="430"/>`).join("")}</g>`,
  waende: `<g fill="#c8694a" stroke="#8f4129" stroke-width="3">${Array.from({ length: 7 }, (_, r) => Array.from({ length: 8 }, (_, c) => `<rect x="${180 + c * 55 + (r % 2) * 22}" y="${430 - (r + 1) * 30}" width="55" height="30"/>`).join("")).join("")}</g><rect x="360" y="340" width="70" height="90" fill="#bfe0f5"/>`,
  dachstuhl: `<rect x="180" y="300" width="440" height="170" fill="#d98c6d"/><g stroke="#b5823f" stroke-width="12" fill="none"><path d="M160 300 L400 140 L640 300 Z"/><path d="M280 220 V300 M400 140 V300 M520 220 V300 M240 300 L400 190 L560 300"/></g>`,
  dach: `<rect x="180" y="300" width="440" height="170" fill="#e9e2d5"/><path d="M150 305 L400 135 L650 305 Z" fill="#7d3b32"/><g fill="#bfe0f5" stroke="#666" stroke-width="4"><rect x="230" y="345" width="90" height="70"/><rect x="480" y="345" width="90" height="70"/></g><rect x="375" y="380" width="60" height="90" fill="#6b4a2f"/>`,
};

/** Einfache Zeichnung eines Bauzustands als Foto-Ersatz. */
export function drawing(stage: Stage, caption: string): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 800 600">
<rect width="800" height="600" fill="#cfe8fa"/><circle cx="690" cy="90" r="40" fill="#ffd75e"/>
<rect y="440" width="800" height="160" fill="#a88a63"/>${HOUSE[stage]}
<text x="24" y="572" font-family="sans-serif" font-size="24" fill="#fff">${caption} (Demo)</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
}

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

export interface Letter {
  art: "Rechnung" | "Angebot";
  firma: string;
  nummer: string;
  datum: string;
  betrag: number;
  leistung: string;
}

export async function letter(data: Letter): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const write = (text: string, y: number, size = 11, font = regular, x = 60) =>
    page.drawText(text, { x, y, size, font });
  const date = data.datum.split("-").reverse().join(".");
  write(data.firma, 780, 18, bold);
  write("Handwerkerstraße 1 · 12345 Musterstadt", 762, 9);
  write(`${data.art} ${data.nummer}`, 690, 16, bold);
  write(`Datum: ${date}`, 668);
  write("Bauvorhaben: Einfamilienhaus, Am Musterweg 7", 650);
  page.drawLine({ start: { x: 60, y: 610 }, end: { x: 535, y: 610 }, thickness: 1 });
  write(data.leistung, 588);
  write(euro.format(data.betrag / 1.19), 588, 11, regular, 440);
  write("Umsatzsteuer 19 %", 566);
  write(euro.format(data.betrag - data.betrag / 1.19), 566, 11, regular, 440);
  page.drawLine({ start: { x: 60, y: 550 }, end: { x: 535, y: 550 }, thickness: 1 });
  write("Gesamtbetrag", 528, 12, bold);
  write(euro.format(data.betrag), 528, 12, bold, 440);
  page.drawText("Erfundenes Muster für die Demo", {
    x: 60,
    y: 60,
    size: 9,
    font: regular,
    color: rgb(0.5, 0.5, 0.5),
  });
  return Buffer.from(await doc.save());
}

/** Schlichtes einseitiges Schreiben. */
export async function sheet(title: string, lines: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  page.drawText(title, { x: 60, y: 760, size: 18, font: bold });
  lines.forEach((line, i) => {
    page.drawText(line, { x: 60, y: 720 - i * 20, size: 11, font: regular });
  });
  page.drawText("Erfundenes Muster für die Demo", {
    x: 60,
    y: 60,
    size: 9,
    font: regular,
    color: rgb(0.5, 0.5, 0.5),
  });
  return Buffer.from(await doc.save());
}

/** Grundriss der Küche; in der zweiten Fassung wandert die Spüle unter das Fenster. */
export async function kitchenPlan(fassung: 1 | 2): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([842, 595]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const black = rgb(0.15, 0.15, 0.15);
  const box = (label: string, x: number, y: number, width: number, height: number) => {
    page.drawRectangle({ x, y, width, height, borderColor: black, borderWidth: 1.5 });
    page.drawText(label, { x: x + 8, y: y + height / 2 - 4, size: 11, font: regular });
  };
  page.drawText(`Küchenplan, Fassung ${fassung}`, { x: 60, y: 540, size: 18, font: bold });
  page.drawRectangle({ x: 60, y: 90, width: 720, height: 420, borderColor: black, borderWidth: 5 });
  // Fenster in der oberen Wand
  page.drawRectangle({ x: 300, y: 505, width: 180, height: 10, color: rgb(0.55, 0.75, 0.95) });
  box("Kühlschrank", 70, 420, 90, 80);
  box("Herd", fassung === 1 ? 340 : 180, 430, 100, 70);
  box("Spüle", fassung === 1 ? 180 : 340, 430, 100, 70);
  box("Arbeitsplatte", 480, 430, 200, 70);
  box("Kochinsel", 300, 230, 220, 90);
  page.drawText("Erfundenes Muster für die Demo", {
    x: 60,
    y: 50,
    size: 9,
    font: regular,
    color: rgb(0.5, 0.5, 0.5),
  });
  return Buffer.from(await doc.save());
}

/** E-Mail im Format .eml. */
export function eml(data: {
  id: string;
  antwortAuf?: string;
  von: string;
  an: string;
  betreff: string;
  zeit: string;
  text: string;
  /** Ohne Angabe nur Text. */
  html?: string;
}): Buffer {
  const header = (value: string) => `=?utf-8?B?${Buffer.from(value).toString("base64")}?=`;
  return Buffer.from(
    [
      `Message-ID: <${data.id}@demo.example>`,
      ...(data.antwortAuf
        ? [`In-Reply-To: <${data.antwortAuf}@demo.example>`, `References: <${data.antwortAuf}@demo.example>`]
        : []),
      `From: ${data.von}`,
      `To: ${data.an}`,
      `Subject: ${header(data.betreff)}`,
      `Date: ${new Date(data.zeit).toUTCString()}`,
      "MIME-Version: 1.0",
      `Content-Type: text/${data.html ? "html" : "plain"}; charset=utf-8`,
      "Content-Transfer-Encoding: 8bit",
      "",
      data.html ?? data.text,
    ].join("\r\n"),
  );
}
