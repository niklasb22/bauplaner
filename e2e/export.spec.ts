import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test } from "@playwright/test";

const require = createRequire(path.resolve("apps/server/package.json"));
const { PDFDocument } = require("pdf-lib") as typeof import("../apps/server/node_modules/pdf-lib");

test("Export mit allen Abschnitten und angehängter Rechnung ergibt ein durchsuchbares PDF", async ({
  page,
  request,
}, info) => {
  test.setTimeout(120_000);
  const suffix = info.project.name;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id?: string }>;
  };
  const upload = async (url: string, name: string, mimeType: string, buffer: Buffer) => {
    const response = await request.post(url, { multipart: { datei: { name, mimeType, buffer } } });
    return ((await response.json()) as { hash: string }).hash;
  };

  const invoice = await PDFDocument.create();
  invoice.addPage().drawText("Originalrechnung Zimmerei", { x: 50, y: 700 });
  const invoiceHash = await upload(
    "/api/dateien",
    "zimmerei.pdf",
    "application/pdf",
    Buffer.from(await invoice.save()),
  );
  const photo = await upload("/api/bilder", "foto.png", "image/png", Buffer.from(await page.screenshot()));
  await run("einstellungen_aendern", { projektstart: "2027-03-01" });
  const { id } = await run("position_anlegen", { name: `Zimmerarbeiten ${suffix}`, dauerTage: 12 });
  const contact = await run("kontakt_anlegen", { name: `Zimmerei ${suffix}`, telefon: "0123 456" });
  const { id: invoiceId } = await run("rechnung_erfassen", {
    kontakt: contact.id,
    betrag: 4200,
    nummer: `Z-${suffix}`,
    datei: invoiceHash,
    aufteilung: [{ position: id }],
  });
  const drawing = await PDFDocument.create();
  drawing.addPage().drawText("Zeichnung Dachstuhl", { x: 50, y: 700 });
  const drawingHash = await upload(
    "/api/dateien",
    "dachstuhl.pdf",
    "application/pdf",
    Buffer.from(await drawing.save()),
  );
  const { id: drawingId } = await run("dokument_erfassen", {
    datei: drawingHash,
    titel: `Statik ${suffix}`,
  });
  const day = suffix === "desktop" ? "2027-03-02" : "2027-03-03";
  await run("wetter_korrigieren", { datum: day, wetterlage: "Schnee", tMin: 0.8, tMax: 5.6 });

  const eml = [
    `Message-ID: <export-${suffix}@example.de>`,
    "From: zimmerei@example.de",
    "To: bau@example.de",
    `Subject: Holzliste ${suffix}`,
    "Date: Tue, 02 Mar 2027 10:00:00 +0100",
    "",
    "Die Holzliste ist bestellt.",
    "",
  ].join("\r\n");
  const mail = await upload("/api/dateien", "holz.eml", "message/rfc822", Buffer.from(eml));
  const { id: mailId } = await run("dokument_erfassen", { datei: mail });

  // Ein WhatsApp-Chat mit Nachrichten an diesem Tag.
  const [year, month, date] = day.split("-");
  const chatText = [
    `# WhatsApp-Chat-Export: Export ${suffix}`,
    "",
    `## ${Number(date)}. ${month === "03" ? "März" : "?"} ${year}`,
    "",
    `[09:30] **Export ${suffix}:** Kran kommt um zehn, ${suffix}.`,
    "",
    "[09:31] **Du:** Passt, danke!",
  ].join("\n");
  const chatHash = await upload("/api/dateien", "chat.md", "text/markdown", Buffer.from(chatText));
  const { id: chatId } = await run("dokument_erfassen", { datei: chatHash });
  const { id: taskId } = await run("aufgabe_anlegen", {
    titel: `Holzschutz klären ${suffix}`,
    position: id,
    kontakt: contact.id,
  });

  await run("tagebuch_schreiben", {
    datum: day,
    text: `## Richtfest ${suffix}\n\nDer [Dachstuhl](pos:${id}) steht. Siehe [Holzmail](doc:${mailId}), [Statikplan](doc:${drawingId}) und [Abschlag](rechnung:${invoiceId}). Offen: [Holzschutz](aufgabe:${taskId}).\n\n![Foto](file:${photo})\n\n<script>alert(1)</script>`,
  });

  await page.goto("/einstellungen");
  await page.getByRole("button", { name: "Als PDF exportieren…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "Angebots-PDFs anhängen" }).check();
  await dialog.screenshot({ path: info.outputPath("dialog.png") });
  await dialog.getByRole("button", { name: "Export starten" }).click();
  const link = page.getByRole("link", { name: "PDF herunterladen" });
  await expect(link).toBeVisible({ timeout: 90_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  const file = info.outputPath("export.pdf");
  await download.saveAs(file);

  const { extractText, getDocumentProxy } = require("unpdf") as {
    getDocumentProxy(data: Uint8Array): Promise<{
      numPages: number;
      getOutline(): Promise<{ title: string; items: unknown[] }[] | null>;
      getPage(n: number): Promise<{ getAnnotations(): Promise<{ url?: string; dest?: string }[]> }>;
      getDestination(name: string): Promise<[object, ...unknown[]] | null>;
      getPageIndex(ref: object): Promise<number>;
    }>;
    extractText(pdf: unknown, options: object): Promise<{ text: string[]; totalPages: number }>;
  };
  const { text, totalPages } = await extractText(
    await getDocumentProxy(new Uint8Array(fs.readFileSync(file))),
    { mergePages: false },
  );
  const all = text.join("\n");
  for (const expected of [
    "Inhalt",
    "Positionen",
    "Terminplan",
    "Kostenübersicht",
    "Bautagebuch",
    "E-Mail-Verläufe",
    "Die Holzliste ist bestellt.",
    "WhatsApp-Chats",
    `Kran kommt um zehn, ${suffix}.`,
    "Passt, danke!",
    `Richtfest ${suffix}`,
    "4.200,00",
    "0123 456",
    "Originalrechnung Zimmerei",
  ]) {
    expect(all).toContain(expected);
  }
  // Vor dem Wetter steht das Symbol statt des Wortes.
  expect(all).toContain("Schnee, 0,8 bis 5,6 °C");
  expect(all).not.toContain("Wetter:");
  // Rufnummern lassen sich auch aus dem PDF heraus anwählen.
  const pdf = await getDocumentProxy(new Uint8Array(fs.readFileSync(file)));
  const annotations: { url?: string; dest?: string }[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    annotations.push(...(await (await pdf.getPage(n)).getAnnotations()));
  }
  expect(annotations.map((a) => a.url)).toContain("tel:0123456");
  // Jede Erwähnung springt auf die Seite, auf der das Erwähnte steht.
  const pageOf = async (name: string) => {
    expect(
      annotations.map((a) => a.dest),
      `kein Link auf ${name}`,
    ).toContain(name);
    const destination = await pdf.getDestination(name);
    return text[await pdf.getPageIndex(destination![0])]!;
  };
  expect(await pageOf(`doc-${mailId}`)).toContain("Die Holzliste ist bestellt.");
  expect(await pageOf(`doc-${drawingId}`)).toContain(`Statik ${suffix}`);
  // Der Chat-Verweis im Tagebuch springt zum Tag im Chat-Abschnitt.
  expect(await pageOf(`doc-${chatId}-${day}`)).toContain(`Kran kommt um zehn, ${suffix}.`);
  expect(await pageOf(`rechnung-${invoiceId}`)).toContain(`Z-${suffix}`);
  expect(await pageOf(`pos-${id}`)).toContain(`Zimmerarbeiten ${suffix}`);
  expect(await pageOf(`kontakt-${contact.id}`)).toContain("Ansprechpartner");
  // Die Aufgabenliste nennt Position und Kontakt.
  expect(await pageOf(`aufgabe-${taskId}`)).toContain(`Zimmerarbeiten ${suffix} · Zimmerei ${suffix}`);
  // „Anlage N“ führt zum Trennblatt, nicht zur Liste der Anlagen.
  const annexes = annotations.filter((a) => a.dest?.startsWith("anlage-"));
  expect(annexes.length).toBeGreaterThan(0);
  for (const { dest } of annexes) {
    expect((await pageOf(dest!)).trim()).toMatch(new RegExp(`^Anlage ${dest!.slice(7)}(?!\\d)`));
  }
  // Überschriften aus dem Tagebuch verändern die Gliederung des PDFs nicht.
  expect(JSON.stringify(await pdf.getOutline())).not.toContain("Richtfest");
  // Das Deckblatt ist die erste Seite und trägt keine Seitenzahl, die zweite schon.
  expect(text[0]).toContain("Baudokumentation");
  expect(text[0]).not.toContain("Seite");
  expect(text[1]).toContain("Seite 2 von");
  // Das Inhaltsverzeichnis nennt die Seite, auf der der Abschnitt wirklich beginnt.
  const tocPage = Number(/Kontakte\s*\n?\s*(\d+)/.exec(text[1]!)?.[1]);
  expect(text[tocPage - 1]).toContain("Ansprechpartner");
  expect(totalPages).toBeGreaterThan(5);

  await page.keyboard.press("Escape");
  await page.goto("/kontakte");
  await expect(page.getByRole("link", { name: "0123 456" }).first()).toHaveAttribute("href", "tel:0123456");
  await page.screenshot({ path: info.outputPath("kontakte.png"), fullPage: true });
  await page.goto("/einstellungen");

  // Zuletzt gewählte Optionen sind vorausgewählt.
  await page.reload();
  await page.getByRole("button", { name: "Als PDF exportieren…" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Angebots-PDFs anhängen" })).toBeChecked();
});
