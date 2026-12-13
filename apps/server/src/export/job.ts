// PDF-Export als Hintergrundauftrag. Es läuft immer nur einer, sein Ergebnis bleibt bis zum nächsten.
import { randomUUID } from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import { berlinDate, DomainError, type ExportJob, type ExportOptions } from "@bauplaner/core";
import { PDFDict, PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { thumbnail } from "../images.ts";
import { mailHtml, mailText, parseMail } from "../mail.ts";
import type { Bauplaner } from "../service.ts";
import { ExportDocument, type MailBody } from "./Document.tsx";
import { type Attachment, collect, type ExportData } from "./data.ts";
import { renderPdf } from "./render.ts";
import { COVER_STYLE, STYLE } from "./style.ts";

export class ExportService {
  private job: ExportJob | null = null;
  private file = "";
  private done: Promise<void> = Promise.resolve();

  constructor(
    private readonly app: Bauplaner,
    private readonly chromiumPath?: string,
  ) {}

  start(options: ExportOptions): ExportJob {
    if (this.job?.status === "laeuft") {
      throw new DomainError("konflikt", "Es läuft bereits ein Export.");
    }
    const job: ExportJob = {
      id: randomUUID(),
      status: "laeuft",
      fortschritt: 0,
      schritt: "Daten werden gesammelt",
      warnungen: [],
      fehler: null,
    };
    const previous = this.file;
    this.job = job;
    this.file = path.join(this.app.dataDir, "tmp", `export-${job.id}.pdf`);
    const target = this.file;
    // Unter der Lesesperre: Solange der Export Dateien liest, wird nichts wiederhergestellt.
    this.done = this.app
      .whileReading(async () => {
        if (previous) await fsp.rm(previous, { force: true });
        await this.run(job, options, target);
        job.status = "fertig";
        job.fortschritt = 100;
        job.schritt = "Fertig";
      })
      .catch((error) => {
        console.error("PDF-Export fehlgeschlagen:", error);
        job.status = "fehler";
        job.fehler = error instanceof DomainError ? error.message : "Der Export ist fehlgeschlagen.";
      });
    return { ...job };
  }

  status(id: string): ExportJob {
    if (this.job?.id !== id) throw new DomainError("nicht_gefunden", "Export nicht gefunden");
    return { ...this.job };
  }

  result(id: string): { path: string; name: string } {
    if (this.status(id).status !== "fertig") {
      throw new DomainError("konflikt", "Der Export ist noch nicht fertig.");
    }
    return { path: this.file, name: `bauprojekt-${berlinDate()}.pdf` };
  }

  /** Wartet auf den laufenden Auftrag (Tests, Herunterfahren). */
  idle(): Promise<void> {
    return this.done;
  }

  private async run(job: ExportJob, options: ExportOptions, target: string): Promise<void> {
    const step = (fortschritt: number, schritt: string) => Object.assign(job, { fortschritt, schritt });
    const data = collect(this.app, options);
    const attachments = await this.loadAttachments(data, options, job);
    const mailBodies = await this.loadMails(data, options, job);

    step(10, "Seiten werden gesetzt");
    const body = renderToStaticMarkup(
      createElement(ExportDocument, {
        data,
        options,
        attachments: attachments.map((a) => a.info),
        mailBodies,
        today: berlinDate(),
      }),
    );
    const main = await renderPdf(
      body,
      options.abschnitte.includes("deckblatt") ? STYLE + COVER_STYLE : STYLE,
      data.projekt.name,
      (hash) => this.image(hash, options),
      // Die Seitenzahl ist vorher unbekannt: Der Balken nähert sich nur an.
      (pages) => step(10 + Math.round((70 * pages) / (pages + 30)), `${pages} Seiten gesetzt`),
      this.chromiumPath,
    );

    step(85, attachments.length > 0 ? "Anlagen werden angehängt" : "Datei wird geschrieben");
    const pdf = await PDFDocument.load(main);
    pdf.setTitle(data.projekt.name);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const known = new Set(font.getCharacterSet());
    // Die Standardschrift kann nur westliche Zeichen, anderes wird ersetzt.
    const printable = (text: string) =>
      [...text].map((c) => (known.has(c.codePointAt(0)!) ? c : "?")).join("");
    // Die Sprungziele von Chromium, nach Namen.
    const targets = pdf.catalog.lookupMaybe(PDFName.of("Dests"), PDFDict);
    for (const { info, document } of attachments) {
      const divider = pdf.addPage([595, 842]);
      // „Anlage N“ führt im Text auf die Liste, im fertigen PDF auf das Trennblatt.
      const name = PDFName.of(`anlage-${info.nummer}`);
      if (targets?.has(name)) targets.set(name, pdf.context.obj([divider.ref, "XYZ", null, null, null]));
      divider.drawText(`Anlage ${info.nummer}`, { x: 50, y: 760, size: 20, font });
      divider.drawText(printable(info.titel), { x: 50, y: 730, size: 12, font, maxWidth: 495 });
      for (const page of await pdf.copyPages(document, document.getPageIndices())) pdf.addPage(page);
    }
    await fsp.writeFile(target, await pdf.save());
  }

  private async image(hash: string, options: ExportOptions) {
    try {
      const { info, path: original } = this.app.getFile(hash);
      if (!info.mimeType.startsWith("image/")) return null;
      if (options.bilder === "reduziert") {
        const small = await thumbnail(this.app, hash, 1200);
        if (small) return { path: small, mimeType: "image/jpeg" };
      }
      return { path: original, mimeType: info.mimeType };
    } catch {
      return null;
    }
  }

  private async loadMails(data: ExportData, options: ExportOptions, job: ExportJob) {
    const bodies = new Map<string, MailBody>();
    for (const mail of data.verlaeufe.flatMap((t) => t.mails)) {
      try {
        const parsed = await parseMail(this.app.getFile(mail.hash).path);
        const html = options.mailsFormatiert ? mailHtml(parsed) : null;
        bodies.set(mail.hash, { text: mailText(parsed), html });
      } catch {
        job.warnungen.push(`Die E-Mail „${mail.titel}“ konnte nicht gelesen werden.`);
      }
    }
    return bodies;
  }

  private async loadAttachments(data: ExportData, options: ExportOptions, job: ExportJob) {
    const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
    const wanted = [
      ...(options.rechnungsPdfs ? data.rechnungen : []).flatMap((r) =>
        r.datei
          ? [
              {
                art: "Rechnung" as const,
                id: r.id,
                hash: r.datei.hash,
                titel: `Rechnung ${r.kontakt.name}${r.nummer && ` ${r.nummer}`}, ${euro.format(r.betrag)}`,
              },
            ]
          : [],
      ),
      ...(options.angebotsPdfs ? data.angebote : []).map((o) => ({
        art: "Angebot" as const,
        id: o.id,
        hash: o.datei.hash,
        titel: `Angebot ${o.kontakt.name} für ${o.pfad}, ${euro.format(o.betrag)}`,
      })),
      ...(options.dokumentPdfs ? data.dokumente : [])
        .filter((d) => d.datei.mimeType === "application/pdf")
        .map((d) => ({
          art: "Dokument" as const,
          id: d.id,
          hash: d.datei.hash,
          titel: `${d.plan ? "Plan" : "Dokument"} ${d.titel}`,
        })),
    ];
    const loaded: { info: Attachment; document: PDFDocument }[] = [];
    for (const { id, ...item } of wanted) {
      // Dieselbe Datei wird nur einmal angehängt.
      const same = loaded.find((l) => l.info.hash === item.hash);
      if (same) {
        same.info.ids.push(id);
        continue;
      }
      try {
        const document = await PDFDocument.load(await fsp.readFile(this.app.getFile(item.hash).path));
        document.getPageIndices();
        loaded.push({ info: { ...item, ids: [id], nummer: loaded.length + 1 }, document });
      } catch (error) {
        console.warn(`Anlage ${item.titel}:`, (error as Error).message);
        job.warnungen.push(
          `„${item.titel}“ konnte nicht angehängt werden (beschädigt oder passwortgeschützt).`,
        );
      }
    }
    return loaded;
  }
}
