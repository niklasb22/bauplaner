import {
  type ContactDetail,
  type ContactInfo,
  type StoredEvent,
  type TimelineEntry,
  upcastEvent,
} from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import { openApp, UI } from "./helpers.ts";

async function setup() {
  const app = await openApp();
  const run = (name: string, input: object) => app.execute(name, input, UI);
  const contact = (name: string) =>
    (app.query("kontakte_lesen", { mitArchivierten: true }) as ContactInfo[]).find((c) => c.name === name);
  const timeline = () => (app.query("zeitachse_lesen", {}) as TimelineEntry[]).map((e) => e.text);
  return { app, run, contact, timeline };
}

describe("Kontakte", () => {
  it("haben mehrere Telefonnummern und E-Mail-Adressen", async () => {
    const { run, contact, timeline } = await setup();
    run("kontakt_anlegen", {
      name: "Müller Bau",
      telefon: ["0170 1", " ", "030 2 (Büro)", "0170 1"],
      email: ["info@mueller.example", "INFO@mueller.example", "buero@mueller.example"],
    });
    expect(contact("Müller Bau")).toMatchObject({
      telefon: ["0170 1", "030 2 (Büro)"],
      email: ["info@mueller.example", "buero@mueller.example"],
    });

    // Ein einzelner Text bleibt erlaubt, so wie vor Version 1.1.
    run("kontakt_anlegen", { name: "Zimmerei", telefon: "0171 5", email: "holz@zimmerei.example" });
    expect(contact("Zimmerei")).toMatchObject({ telefon: ["0171 5"], email: ["holz@zimmerei.example"] });

    run("kontakt_aendern", { kontakt: "Müller Bau", telefon: ["030 2 (Büro)"] });
    expect(contact("Müller Bau")?.telefon).toEqual(["030 2 (Büro)"]);
    expect(timeline()[0]).toBe("Kontakt „Müller Bau“: Telefon geändert");
    // Dieselbe Liste noch einmal ist keine Änderung.
    expect(run("kontakt_aendern", { kontakt: "Müller Bau", telefon: ["030 2 (Büro)"] }).geaendert).toBe(
      false,
    );
  });

  it("lesen alte Ereignisse mit einem Feld je Telefon und E-Mail", () => {
    const old = (data: object): StoredEvent => ({
      seq: 1,
      id: "e",
      streamId: "contact-x",
      streamVersion: 1,
      type: "ContactCreated",
      schemaVersion: 1,
      data: {
        contactId: "01940000-0000-7000-8000-000000000001",
        name: "A",
        contactPerson: "",
        note: "",
        ...data,
      },
      meta: { source: "ui", correlationId: "c" },
      recordedAt: "2027-01-01T00:00:00.000Z",
    });
    const upcast = (data: object) => upcastEvent(old(data)).data;
    expect(
      upcast({ phone: "0170 1, Durchwahl 2", email: "a@x.example, b@x.example; c@x.example" }),
    ).toMatchObject({
      phones: ["0170 1, Durchwahl 2"],
      emails: ["a@x.example", "b@x.example", "c@x.example"],
    });
    expect(upcast({ phone: "", email: "Eva Bau <eva@bau.example>" })).toMatchObject({
      phones: [],
      emails: ["Eva Bau <eva@bau.example>"],
    });
  });
});

describe("Kontakte zusammenführen", () => {
  it("übernimmt Angaben und Verweise und löst den doppelten Kontakt auf", async () => {
    const { app, run, contact, timeline } = await setup();
    run("kontakt_anlegen", {
      name: "Bauherr",
      ansprechpartner: "Eva",
      telefon: ["0170 1"],
      email: ["bau@gmail.example"],
      notiz: "Hauptadresse",
    });
    run("kontakt_anlegen", {
      name: "Bauherr (alt)",
      ansprechpartner: "Eva Muster",
      telefon: ["0170 1", "030 9"],
      email: ["BAU@gmail.example", "bau@googlemail.example"],
      notiz: "Alte Adresse",
      bauherr: true,
    });
    run("position_anlegen", { name: "Garten", kontakt: "Bauherr (alt)" });
    run("rechnung_erfassen", { kontakt: "Bauherr (alt)", betrag: 50, status: "erwartet" });
    run("notiz_anlegen", { datum: "2027-06-01", titel: "Termin", teilnehmer: ["Bauherr", "Bauherr (alt)"] });
    run("kontakt_archivieren", { kontakt: "Bauherr (alt)" });

    const version = contact("Bauherr")!.version;
    run("kontakte_zusammenfuehren", {
      kontakt: "Bauherr",
      aufloesen: "Bauherr (alt)",
      erwarteteVersion: version,
    });

    expect(contact("Bauherr (alt)")).toBeUndefined();
    const merged = app.query("kontakt_lesen", { kontakt: "Bauherr" }) as ContactDetail;
    expect(merged).toMatchObject({
      ansprechpartner: "Eva",
      telefon: ["0170 1", "030 9"],
      email: ["bau@gmail.example", "bau@googlemail.example"],
      notiz: "Hauptadresse\n\nAlte Adresse\n\nAnsprechpartner bei „Bauherr (alt)“: Eva Muster",
      bauherr: true,
      positionen: [{ pfad: "Garten" }],
      rechnungssumme: 50,
    });
    expect(merged.notizen.map((n) => n.teilnehmer.map((t) => t.name))).toEqual([["Bauherr"]]);
    expect(timeline().slice(0, 2)).toEqual([
      "Kontakt „Bauherr (alt)“ mit „Bauherr“ zusammengeführt",
      "Kontakt „Bauherr“: Telefon, E-Mail, Notiz, Bauherr geändert",
    ]);
  });

  it("weist sich selbst, Unbekanntes und veraltete Stände ab", async () => {
    const { run } = await setup();
    run("kontakt_anlegen", { name: "A" });
    run("kontakt_anlegen", { name: "B", email: ["b@x.example"] });
    expect(() => run("kontakte_zusammenfuehren", { kontakt: "A", aufloesen: "A" })).toThrow(
      "mit sich selbst",
    );
    expect(() => run("kontakte_zusammenfuehren", { kontakt: "A", aufloesen: "C" })).toThrow();
    run("kontakt_aendern", { kontakt: "A", notiz: "neu" });
    expect(() =>
      run("kontakte_zusammenfuehren", { kontakt: "A", aufloesen: "B", erwarteteVersion: 1 }),
    ).toThrow();
    expect(run("kontakte_zusammenfuehren", { kontakt: "A", aufloesen: "B" }).geaendert).toBe(true);
  });
});
