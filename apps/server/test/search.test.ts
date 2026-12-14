import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import type { Marked, SearchHit } from "@bauplaner/core";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { openApp, UI } from "./helpers.ts";

const sample = readFileSync(new URL("../../../fixtures/chats/whatsapp-beispiel.md", import.meta.url), "utf8");
const marked = (parts: Marked[]) => parts.filter((p) => p.treffer).map((p) => p.text);
const flat = (parts: Marked[]) => parts.map((p) => p.text).join("");

describe("Suche", () => {
  it("findet alles, verzeiht Tippfehler und liest PDFs, E-Mails und Chats", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const upload = (content: Buffer | string, name: string, mimeType: string) =>
      app.addFile({ stream: Readable.from([Buffer.from(content)]), name, mimeType }, UI);
    const search = async (q: string) =>
      (await app.search(q)).map((h: SearchHit) => [h.art, flat(h.titel)] as [string, string]);

    const wall = run("position_anlegen", { name: "Mauerwerk EG", beschreibung: "Kalksandstein, 17,5 cm" })
      .id!;
    run("kontakt_anlegen", { name: "Müller Bau", telefon: ["0170 1234567"] });
    run("tagebuch_schreiben", { datum: "2027-04-02", anhaengen: "Decke über EG betoniert, Pumpe kam spät." });
    run("aufgabe_anlegen", { titel: "Bewehrungsplan prüfen", position: wall });
    run("wissen_anlegen", { titel: "Estrich", text: "Trocknung mindestens 28 Tage." });

    const pdf = await PDFDocument.create();
    pdf.addPage().drawText("Leistungsverzeichnis Betonstahl B500 geliefert", { x: 50, y: 700 });
    const pdfFile = await upload(Buffer.from(await pdf.save()), "lv.pdf", "application/pdf");
    run("dokument_erfassen", { datei: pdfFile.hash, titel: "Lieferschein 17" });

    const mail = [
      "Message-ID: <s1@example.de>",
      "From: Statik <statik@example.de>",
      "To: Bau <bau@example.de>",
      "Subject: Nachweis",
      "Date: Mon, 26 Apr 2027 08:00:00 +0000",
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Der Ringanker braucht vier Stäbe.",
      "",
    ].join("\r\n");
    const mailFile = await upload(mail, "nachweis.eml", "message/rfc822");
    run("dokument_erfassen", { datei: mailFile.hash });
    const chatFile = await upload(sample, "chat.md", "text/markdown");
    const chat = run("dokument_erfassen", { datei: chatFile.hash }).id!;

    // Umlaute in beiden Richtungen, Tippfehler, Wortanfänge.
    expect(await search("Mueller")).toContainEqual(["kontakt", "Müller Bau"]);
    expect(await search("müler")).toContainEqual(["kontakt", "Müller Bau"]);
    expect((await search("Mauerwek"))[0]).toEqual(["position", "Mauerwerk EG"]);
    expect(await search("kalksand")).toEqual([["position", "Mauerwerk EG"]]);
    expect(await search("0170")).toEqual([["kontakt", "Müller Bau"]]);
    expect((await search("Pumpe"))[0]).toEqual(["tag", "Tagebuch 02.04.2027"]);
    expect(await search("Trocknung")).toEqual([["wissen", "Estrich"]]);
    // Eine Aufgabe findet sich auch über ihre Position.
    expect(await search("bewehrungsplan mauerwerk")).toEqual([["aufgabe", "Bewehrungsplan prüfen"]]);

    // Der Text des PDFs, markiert im Auszug.
    const [steel] = await app.search("betonstahl");
    expect(steel).toMatchObject({ art: "dokument", untertitel: expect.stringContaining("Dokument vom") });
    expect(marked(steel!.auszug)).toEqual(["Betonstahl"]);
    // Der Text der E-Mail.
    expect(await search("ringanker")).toEqual([["dokument", "Nachweis"]]);

    // Chats je Tag, mit Sprungziel.
    const [banner] = await app.search("Werbebanner");
    expect(banner).toMatchObject({ art: "chat", id: chat, anker: "2026-10-31", datum: "2026-10-31" });
    expect(marked(banner!.auszug)).toEqual(["Werbebanner"]);

    // Mehrere Wörter: erst alle, sonst eines.
    expect((await search("Müller Mauerwerk")).map(([art]) => art).sort()).toEqual([
      "aufgabe",
      "kontakt",
      "position",
    ]);
    expect(await search("xyzzy")).toEqual([]);
    expect(await search("a")).toEqual([]);

    // Änderungen sind sofort zu finden, Archiviertes nicht mehr.
    run("position_archivieren", { position: wall });
    expect(await search("kalksand")).toEqual([]);
    run("position_anlegen", { name: "Dachdämmung" });
    expect(await search("daemmung")).toEqual([["position", "Dachdämmung"]]);
  });
});
