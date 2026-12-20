import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { openApp, UI } from "./helpers.ts";

describe("Doppelte Dateien", () => {
  it("findet Rechnungs-PDFs auch ohne Rechnungsdatum, bis die Rechnung archiviert wird", async () => {
    const app = await openApp();
    const upload = (name: string) =>
      app.addFile(
        {
          stream: Readable.from([Buffer.from("%PDF-1.4 Abschlag")]),
          name,
          mimeType: "application/pdf",
        },
        UI,
      );
    const kontakt = app.execute("kontakt_anlegen", { name: "Müller Bau" }, UI).id;
    const datei = (await upload("abschlag.pdf")).hash;
    const rechnung = app.execute(
      "rechnung_erfassen",
      { kontakt, datei, betrag: 400, nummer: "AB-123", status: "erwartet" },
      UI,
    ).id;
    expect((await upload("kopie.pdf")).dokumente).toMatchObject([
      { art: "rechnung", id: rechnung, titel: "Rechnung Müller Bau AB-123", datum: null },
    ]);
    app.execute("rechnung_archivieren", { rechnung }, UI);
    expect((await upload("kopie.pdf")).dokumente).toEqual([]);
  });

  it("nennt beim Hochladen die Dokumente mit genau diesem Inhalt, unabhängig vom Namen", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const upload = (content: string, name: string) =>
      app.addFile(
        { stream: Readable.from([Buffer.from(`%PDF-1.4 ${content}`)]), name, mimeType: "application/pdf" },
        UI,
      );

    const first = await upload("eins", "plan.pdf");
    expect(first.dokumente).toEqual([]);
    const plan = run("dokument_erfassen", {
      datei: first.hash,
      titel: "Küche",
      datum: "2027-05-10",
      plan: true,
    }).id!;

    // Gleicher Inhalt, anderer Name: dieselbe Datei.
    expect((await upload("eins", "scan-0815.pdf")).dokumente).toEqual([
      { art: "doc", id: plan, titel: "Küche", datum: "2027-05-10", plan: true, fruehereFassung: null },
    ]);
    // Gleicher Name, anderer Inhalt: keine.
    const second = await upload("zwei", "plan.pdf");
    expect(second.dokumente).toEqual([]);

    // Auch eine frühere Fassung zählt.
    run("dokument_neue_fassung", {
      dokument: plan,
      datei: second.hash,
      aenderung: "neu",
      datum: "2027-05-20",
    });
    expect((await upload("eins", "alt.pdf")).dokumente).toMatchObject([{ id: plan, fruehereFassung: 1 }]);

    // Ein bewusst doppelt abgelegtes Dokument erscheint mit; archivierte zählen nicht.
    const copy = run("dokument_erfassen", { datei: second.hash, titel: "Kopie", datum: "2027-06-01" }).id!;
    expect((await upload("zwei", "x.pdf")).dokumente.map((d) => d.titel)).toEqual(["Kopie", "Küche"]);
    run("dokument_archivieren", { dokument: copy });
    expect((await upload("zwei", "x.pdf")).dokumente.map((d) => d.titel)).toEqual(["Küche"]);
  });
});
