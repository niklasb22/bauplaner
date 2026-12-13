// Ein erfundener Hausbau, der vor gut drei Monaten begonnen hat. Alle Änderungen laufen über die
// normalen Befehle, nur die Uhr wird für jeden Schritt zurückgestellt.
import { Readable } from "node:stream";
import { berlinDate } from "@bauplaner/core";
import { Bauplaner } from "../service.ts";
import { drawing, eml, kitchenPlan, type Letter, letter, type Stage, sheet } from "./files.ts";

const ORIGIN = { source: "ui" } as const;
const DAY_MS = 86_400_000;
/** Heutiger Tag des Bauvorhabens. */
const TODAY = 100;

export async function seedDemo(dir: string, today = berlinDate()): Promise<void> {
  /** Kalendertag des Tages `n` seit Projektstart. */
  const day = (n: number) => new Date(Date.parse(today) + (n - TODAY) * DAY_MS).toISOString().slice(0, 10);
  let now = new Date();
  const app = await Bauplaner.open(dir, () => now);

  const run = (name: string, input: object) => app.execute(name, input, ORIGIN);
  const steps: { at: number; action: () => unknown }[] = [];
  /** Merkt eine Änderung vor; ausgeführt wird in zeitlicher Reihenfolge. */
  const on = (at: number, action: () => unknown) => steps.push({ at, action });
  const command = (at: number, name: string, input: object) => on(at, () => run(name, input));

  const file = async (buffer: Buffer, name: string, mimeType: string) =>
    (await app.addFile({ stream: Readable.from([buffer]), name, mimeType }, ORIGIN)).hash;
  const photo = async (stage: Stage, caption: string) =>
    file(await drawing(stage, caption), `${stage}.jpg`, "image/jpeg");
  const pdf = async (data: Letter) =>
    file(await letter(data), `${data.art}-${data.nummer}.pdf`, "application/pdf");

  command(-20, "einstellungen_aendern", {
    name: "Demo: Einfamilienhaus Musterweg 7",
    projektstart: day(0),
    ort: { name: "Musterstadt (Demo)", breite: 50.11, laenge: 8.68 },
  });

  /** IDs, auf die später verwiesen wird. */
  const ids: Record<string, string> = {};

  const contacts: [string, string, string][] = [
    ["Architekturbüro Weber", "Jana Weber", "069 1000-10"],
    ["Tiefbau Krüger", "Ali Krüger", "069 1000-20"],
    ["Bau Hoffmann GmbH", "Peter Hoffmann", "069 1000-30"],
    ["Zimmerei Lindner", "Sofie Lindner", "069 1000-40"],
    ["Dachdeckerei Braun", "Markus Braun", "069 1000-50"],
    ["Fensterwerk Nord", "Eva Sommer", "069 1000-60"],
    ["Elektro Yilmaz", "Deniz Yilmaz", "069 1000-70"],
    ["Haustechnik Vogel", "Tom Vogel", "069 1000-80"],
  ];
  for (const [name, ansprechpartner, telefon] of contacts) {
    const email = `info@${name.split(" ")[0]!.toLowerCase()}.example`;
    command(-20, "kontakt_anlegen", { name, ansprechpartner, telefon, email });
  }

  const group = (name: string, uebergeordnet?: string) =>
    command(-18, "position_anlegen", { name, ...(uebergeordnet && { uebergeordnet }) });
  const task = (
    name: string,
    uebergeordnet: string,
    dauerTage: number,
    kontakt: string | null,
    after: [string, number?][] = [],
  ) => {
    command(-18, "position_anlegen", {
      name,
      uebergeordnet,
      dauerTage,
      ...(kontakt ? { kontakt } : { eigenleistung: true }),
    });
    for (const [vorgaenger, wartetage = 0] of after) {
      command(-17, "abhaengigkeit_setzen", { position: name, vorgaenger, wartetage });
    }
  };

  group("Planung");
  task("Bauantrag", "Planung", 18, "Architekturbüro Weber");
  task("Bodengutachten", "Planung", 4, "Tiefbau Krüger");
  group("Erdarbeiten");
  task("Aushub", "Erdarbeiten", 6, "Tiefbau Krüger", [["Bauantrag"], ["Bodengutachten"]]);
  task("Kanalanschluss", "Erdarbeiten", 5, "Tiefbau Krüger", [["Aushub"]]);
  group("Rohbau");
  task("Bodenplatte", "Rohbau", 10, "Bau Hoffmann GmbH", [["Kanalanschluss"]]);
  task("Mauerwerk EG", "Rohbau", 14, "Bau Hoffmann GmbH", [["Bodenplatte", 5]]);
  task("Decke EG", "Rohbau", 8, "Bau Hoffmann GmbH", [["Mauerwerk EG"]]);
  task("Mauerwerk OG", "Rohbau", 12, "Bau Hoffmann GmbH", [["Decke EG", 3]]);
  task("Dachstuhl", "Rohbau", 6, "Zimmerei Lindner", [["Mauerwerk OG"]]);
  group("Gebäudehülle");
  task("Dacheindeckung", "Gebäudehülle", 10, "Dachdeckerei Braun", [["Dachstuhl"]]);
  task("Fenster und Haustür", "Gebäudehülle", 6, "Fensterwerk Nord", [["Dacheindeckung"]]);
  group("Ausbau");
  task("Elektroinstallation", "Ausbau", 15, "Elektro Yilmaz", [["Fenster und Haustür"]]);
  task("Sanitär und Heizung", "Ausbau", 18, "Haustechnik Vogel", [["Fenster und Haustür"]]);
  task("Innenputz", "Ausbau", 10, "Bau Hoffmann GmbH", [["Elektroinstallation"], ["Sanitär und Heizung"]]);
  task("Estrich", "Ausbau", 5, "Bau Hoffmann GmbH", [["Innenputz"]]);
  task("Fliesen und Böden", "Ausbau", 14, null, [["Estrich", 28]]);
  task("Malerarbeiten", "Ausbau", 10, null, [["Fliesen und Böden"]]);
  group("Außenanlagen");
  task("Hof und Garten", "Außenanlagen", 12, null, [["Malerarbeiten"]]);

  // Position, Start, Ende, Tag der Rechnung. Abgeschlossen wird erst mit der Rechnung, weil die
  // Prognose sonst zwischen Fertigstellung und Rechnung zu niedrig läge.
  const finished: [string, number, number, number][] = [
    ["Bodengutachten", 0, 3, 6],
    ["Bauantrag", 0, 17, 20],
    ["Aushub", 19, 24, 34],
    ["Kanalanschluss", 26, 30, 34],
    ["Bodenplatte", 32, 42, 46],
    ["Mauerwerk EG", 48, 62, 66],
    ["Decke EG", 63, 70, 76],
    ["Mauerwerk OG", 74, 87, 90],
    ["Dachstuhl", 89, 94, 97],
  ];
  for (const [position, start, end, billed] of finished) {
    command(start, "position_aendern", { position, status: "in_arbeit", istStart: day(start) });
    // Ein halber Tag später: nach der Rechnung desselben Tages.
    command(billed + 0.5, "position_aendern", {
      position,
      status: "abgeschlossen",
      fortschritt: 100,
      istEnde: day(end),
    });
  }
  command(34.5, "position_aendern", { position: "Planung", status: "abgeschlossen" });
  command(34.5, "position_aendern", { position: "Erdarbeiten", status: "abgeschlossen" });
  command(97.5, "position_aendern", { position: "Rohbau", status: "abgeschlossen" });
  command(96, "position_aendern", { position: "Gebäudehülle", status: "in_arbeit" });
  command(96, "position_aendern", {
    position: "Dacheindeckung",
    status: "in_arbeit",
    istStart: day(96),
    fortschritt: 40,
  });
  command(70, "position_aendern", { position: "Fenster und Haustür", status: "beauftragt" });

  const estimates: [string, number][] = [
    ["Bauantrag", 9500],
    ["Bodengutachten", 1800],
    ["Aushub", 14000],
    ["Kanalanschluss", 7500],
    ["Bodenplatte", 26000],
    ["Mauerwerk EG", 32000],
    ["Decke EG", 18000],
    ["Mauerwerk OG", 28000],
    ["Dachstuhl", 16500],
    ["Dacheindeckung", 21000],
    ["Fenster und Haustür", 27000],
    ["Elektroinstallation", 19000],
    ["Sanitär und Heizung", 46000],
    ["Innenputz", 14000],
    ["Estrich", 7000],
    ["Fliesen und Böden", 16000],
    ["Malerarbeiten", 3500],
    ["Hof und Garten", 12000],
  ];
  for (const [position, betrag] of estimates) {
    command(-10, "schaetzung_setzen", { position, betrag, begruendung: "Kostenschätzung Architektur" });
  }
  command(28, "schaetzung_setzen", {
    position: "Bodenplatte",
    betrag: 29500,
    begruendung: "Zusätzliche Dämmung laut Bodengutachten",
  });

  const offer = (
    at: number,
    position: string,
    kontakt: string,
    betrag: number,
    nummer: string,
    take: boolean,
  ) =>
    on(at, async () => {
      const datei = await pdf({
        art: "Angebot",
        firma: kontakt,
        nummer,
        datum: day(at),
        betrag,
        leistung: `Angebot ${position}`,
      });
      const { id } = run("angebot_erfassen", { position, kontakt, datum: day(at), betrag, datei });
      ids[nummer] = id as string;
      if (take) {
        run("schaetzung_setzen", { position, betrag, begruendung: "Angebot angenommen", angebot: id });
      }
    });
  offer(55, "Dacheindeckung", "Dachdeckerei Braun", 23400, "A-2041", true);
  offer(65, "Fenster und Haustür", "Fensterwerk Nord", 31200, "A-117", true);
  offer(92, "Sanitär und Heizung", "Haustechnik Vogel", 52800, "A-556", false);

  interface Bill {
    at: number;
    firma: string;
    nummer: string;
    betrag: number;
    aufteilung: object[];
    /** Ohne Angabe noch offen. */
    bezahlt?: number;
    faellig?: number;
  }
  const bills: Bill[] = [
    {
      at: 6,
      firma: "Tiefbau Krüger",
      nummer: "TK-311",
      betrag: 1785,
      aufteilung: [{ position: "Bodengutachten" }],
      bezahlt: 12,
    },
    {
      at: 20,
      firma: "Architekturbüro Weber",
      nummer: "AW-07",
      betrag: 9800,
      aufteilung: [{ position: "Bauantrag" }],
      bezahlt: 27,
    },
    {
      at: 34,
      firma: "Tiefbau Krüger",
      nummer: "TK-348",
      betrag: 23150,
      aufteilung: [
        { position: "Aushub", betrag: 15400 },
        { position: "Kanalanschluss", betrag: 7750 },
      ],
      bezahlt: 45,
    },
    {
      at: 46,
      firma: "Bau Hoffmann GmbH",
      nummer: "2026-181",
      betrag: 30900,
      aufteilung: [{ position: "Bodenplatte" }],
      bezahlt: 56,
    },
    {
      at: 66,
      firma: "Bau Hoffmann GmbH",
      nummer: "2026-204",
      betrag: 33400,
      aufteilung: [{ position: "Mauerwerk EG" }],
      bezahlt: 75,
    },
    {
      at: 76,
      firma: "Bau Hoffmann GmbH",
      nummer: "2026-219",
      betrag: 18600,
      aufteilung: [{ position: "Decke EG" }],
      faellig: 90,
    },
    {
      at: 90,
      firma: "Bau Hoffmann GmbH",
      nummer: "2026-233",
      betrag: 29200,
      aufteilung: [{ position: "Mauerwerk OG" }],
      faellig: 110,
    },
    {
      at: 97,
      firma: "Zimmerei Lindner",
      nummer: "ZL-88",
      betrag: 17250,
      aufteilung: [{ position: "Dachstuhl" }],
      faellig: 111,
    },
  ];
  for (const bill of bills) {
    on(bill.at, async () => {
      const datei = await pdf({
        art: "Rechnung",
        firma: bill.firma,
        nummer: bill.nummer,
        datum: day(bill.at),
        betrag: bill.betrag,
        leistung: "Leistungen laut Aufmaß",
      });
      const { id } = run("rechnung_erfassen", {
        kontakt: bill.firma,
        nummer: bill.nummer,
        betrag: bill.betrag,
        datum: day(bill.at),
        faellig: day(bill.faellig ?? bill.at + 14),
        datei,
        aufteilung: bill.aufteilung,
      });
      ids[bill.nummer] = id as string;
    });
    if (bill.bezahlt !== undefined) {
      command(bill.bezahlt, "rechnung_aendern", {
        rechnung: bill.nummer,
        status: "bezahlt",
        bezahltAm: day(bill.bezahlt),
      });
    }
  }
  command(95, "rechnung_erfassen", {
    kontakt: "Dachdeckerei Braun",
    status: "erwartet",
    betrag: 11700,
    notiz: "Abschlag nach halber Dachfläche",
    aufteilung: [{ position: "Dacheindeckung" }],
  });

  command(-5, "feld_anlegen", { bezeichnung: "Anwesende Firmen", typ: "kontakte" });
  command(-5, "feld_anlegen", { bezeichnung: "Personen vor Ort", typ: "zahl" });

  interface Entry {
    at: number;
    text: string;
    firmen: string[];
    personen: number;
    wetter: [string, number, number, number];
    foto?: [Stage, string];
  }
  const diary: Entry[] = [
    {
      at: 19,
      text: "Baustelle eingerichtet. Der [Aushub] hat begonnen, der Boden ist wie im Gutachten beschrieben.",
      firmen: ["Tiefbau Krüger"],
      personen: 3,
      wetter: ["Sonnig", 9, 21, 0],
      foto: ["grube", "Baugrube"],
    },
    {
      at: 27,
      text: "Kanalanschluss verlegt und eingemessen.\n\n- Revisionsschacht gesetzt\n- Leerrohr für Strom mitverlegt",
      firmen: ["Tiefbau Krüger"],
      personen: 2,
      wetter: ["Bewölkt", 11, 17, 0.4],
    },
    {
      at: 38,
      text: "**Bodenplatte betoniert.** Sieben Fahrmischer, keine Unterbrechung. Die nächsten Tage feucht halten.",
      firmen: ["Bau Hoffmann GmbH"],
      personen: 6,
      wetter: ["Leicht bewölkt", 12, 19, 0],
      foto: ["platte", "Bodenplatte"],
    },
    {
      at: 49,
      text: "Erste Steinreihe im Erdgeschoss gesetzt, Sperrbahn geprüft.",
      firmen: ["Bau Hoffmann GmbH"],
      personen: 4,
      wetter: ["Nebel, später sonnig", 8, 18, 0],
    },
    {
      at: 58,
      text: "Regen am Vormittag, ab Mittag weitergemauert. Fensteröffnung in der Küche war 10 cm zu schmal und wurde sofort geändert.",
      firmen: ["Bau Hoffmann GmbH"],
      personen: 3,
      wetter: ["Regen", 7, 12, 11.5],
    },
    {
      at: 62,
      text: "Erdgeschoss steht. Abnahme der Wände mit dem Architekturbüro.",
      firmen: ["Bau Hoffmann GmbH", "Architekturbüro Weber"],
      personen: 5,
      wetter: ["Sonnig", 6, 16, 0],
      foto: ["waende", "Mauerwerk Erdgeschoss"],
    },
    {
      at: 70,
      text: "Decke über dem Erdgeschoss betoniert.",
      firmen: ["Bau Hoffmann GmbH"],
      personen: 6,
      wetter: ["Bewölkt", 5, 11, 0.2],
    },
    {
      at: 87,
      text: "Mauerwerk im Obergeschoss fertig, Ringanker geschalt.",
      firmen: ["Bau Hoffmann GmbH"],
      personen: 4,
      wetter: ["Sturmböen", 3, 9, 4.2],
    },
    {
      at: 94,
      text: "## Richtfest\n\nDer Dachstuhl steht. Vielen Dank an alle, die mitgeholfen haben!",
      firmen: ["Zimmerei Lindner", "Bau Hoffmann GmbH"],
      personen: 24,
      wetter: ["Sonnig, kalt", -1, 6, 0],
      foto: ["dachstuhl", "Dachstuhl mit Richtkranz"],
    },
    {
      at: 99,
      text: "Dachdeckung zu etwa 40 % fertig. Unterspannbahn ist überall dicht.",
      firmen: ["Dachdeckerei Braun"],
      personen: 3,
      wetter: ["Bewölkt", 1, 5, 0],
      foto: ["dach", "Dacheindeckung"],
    },
  ];
  for (const entry of diary) {
    on(entry.at, async () => {
      const image = entry.foto && `\n\n![${entry.foto[1]}](file:${await photo(...entry.foto)})`;
      const positions = app.query("positionen_lesen", {}) as { kinder: { id: string; name: string }[] }[];
      const all = positions.flatMap((p) => p.kinder);
      // [Name] wird zum Verweis auf die Position.
      const text = entry.text.replace(/\[([^\]]+)\]/g, (match, name) => {
        const found = all.find((p) => p.name === name);
        return found ? `[${name}](pos:${found.id})` : match;
      });
      run("tagebuch_schreiben", {
        datum: day(entry.at),
        text: text + (image ?? ""),
        felder: { "Anwesende Firmen": entry.firmen, "Personen vor Ort": entry.personen },
      });
      const [wetterlage, tMin, tMax, niederschlagMm] = entry.wetter;
      run("wetter_korrigieren", { datum: day(entry.at), wetterlage, tMin, tMax, niederschlagMm });
    });
  }

  command(52, "notiz_anlegen", {
    datum: day(52),
    titel: "Telefonat Fensterbau",
    teilnehmer: ["Fensterwerk Nord"],
    text: "Lieferzeit derzeit acht Wochen. Aufmaß erst, wenn die Decke steht.",
  });
  command(88, "notiz_anlegen", {
    datum: day(88),
    titel: "Baubesprechung",
    teilnehmer: ["Architekturbüro Weber", "Elektro Yilmaz", "Haustechnik Vogel"],
    text: "- Wallbox: Leerrohr bis zum Stellplatz vorsehen\n- Fußbodenheizung auch im Flur\n- Termin für Schlitzarbeiten nach Fenstereinbau",
  });

  const attachment = async (buffer: Buffer, name: string) => file(buffer, name, "application/pdf");

  on(18, async () => {
    const datei = await attachment(
      await sheet("Baugenehmigung", [
        "Bauvorhaben: Einfamilienhaus, Am Musterweg 7",
        "Die Genehmigung ist drei Jahre gültig.",
        "Baubeginn ist eine Woche vorher anzuzeigen.",
      ]),
      "Baugenehmigung.pdf",
    );
    ids.genehmigung = run("dokument_erfassen", {
      datei,
      titel: "Baugenehmigung",
      datum: day(18),
      positionen: ["Bauantrag"],
    }).id as string;
  });

  on(55, async () => {
    const datei = await attachment(await kitchenPlan(1), "Kuechenplan-1.pdf");
    ids.kuechenplan = run("dokument_erfassen", {
      datei,
      titel: "Küchenplan",
      datum: day(55),
      plan: true,
      positionen: ["Sanitär und Heizung", "Elektroinstallation"],
    }).id as string;
  });
  on(93, async () => {
    const datei = await attachment(await kitchenPlan(2), "Kuechenplan-2.pdf");
    run("dokument_neue_fassung", {
      dokument: ids.kuechenplan,
      datei,
      aenderung: "Spüle unter das Fenster, Herd nach links",
      datum: day(93),
    });
  });

  const fenster = "Eva Sommer <info@fensterwerk.example>";
  const bauherr = "Familie Muster <familie@muster.example>";
  const mail = async (data: Parameters<typeof eml>[0], positionen: string[]) => {
    const datei = await file(eml(data), `${data.id}.eml`, "message/rfc822");
    ids[data.id] = run("dokument_erfassen", { datei, positionen }).id as string;
  };
  on(59, () =>
    mail(
      {
        id: "aufmass",
        von: bauherr,
        an: fenster,
        betreff: "Küchenfenster verbreitert",
        zeit: `${day(59)}T09:12:00Z`,
        text: "Guten Tag Frau Sommer,\n\ndie Öffnung für das Küchenfenster wurde um 10 cm verbreitert.\nBitte berücksichtigen Sie das beim Aufmaß.\n\nViele Grüße\nFamilie Muster\n",
      },
      ["Fenster und Haustür"],
    ),
  );
  on(60, () =>
    mail(
      {
        id: "aufmass-antwort",
        antwortAuf: "aufmass",
        von: fenster,
        an: bauherr,
        betreff: "Re: Küchenfenster verbreitert",
        html: '<p>Guten Morgen,</p><p>ist notiert, wir messen <b>nach dem Betonieren der Decke</b> auf.</p><table border="0"><tr><td style="color:#257de0;font-weight:bold">Fensterwerk Nord</td></tr><tr><td>Eva Sommer, Aufmaß und Montage</td></tr></table><blockquote>die Öffnung für das Küchenfenster wurde um 10 cm verbreitert.</blockquote>',
        zeit: `${day(60)}T07:40:00Z`,
        text: "Guten Morgen,\n\nist notiert, wir messen nach dem Betonieren der Decke auf.\n\nMit freundlichen Grüßen\nEva Sommer\n\n> die Öffnung für das Küchenfenster wurde um 10 cm verbreitert.\n> Bitte berücksichtigen Sie das beim Aufmaß.\n",
      },
      ["Fenster und Haustür"],
    ),
  );

  const position = (name: string) => {
    const roots = app.query("positionen_lesen", {}) as { kinder: { id: string; name: string }[] }[];
    return `[${name}](pos:${roots.flatMap((p) => p.kinder).find((p) => p.name === name)!.id})`;
  };
  on(68, () => {
    ids.wissen = run("wissen_anlegen", {
      titel: "Haustechnik",
      text: "Sammelstelle für Überlegungen rund um Heizung, Wasser und Strom.",
    }).id as string;
  });
  on(93.5, () => {
    run("wissen_anlegen", {
      titel: "Heizung",
      uebergeordnet: ids.wissen,
      text: [
        "## Wärmepumpe oder Gas?",
        "",
        "Entschieden für die **Luft-Wasser-Wärmepumpe** mit Fußbodenheizung.",
        "",
        `- Angebot: [A-556 von Haustechnik Vogel](angebot:${ids["A-556"]})`,
        `- Gehört zu ${position("Sanitär und Heizung")}`,
        "- Offen: Aufstellort der Außeneinheit, Abstand zum Nachbarn prüfen",
      ].join("\n"),
    });
  });
  on(98, () => {
    run("wissen_anlegen", {
      titel: "Küche",
      text: [
        `Aktueller Stand im [Küchenplan](doc:${ids.kuechenplan}).`,
        "",
        `Das Fenster wurde verbreitert, siehe [E-Mail an das Fensterwerk](doc:${ids.aufmass}).`,
        `Die Decke ist laut [Rechnung 2026-219](rechnung:${ids["2026-219"]}) abgerechnet.`,
        `Vorgaben aus der [Baugenehmigung](doc:${ids.genehmigung}) beachten.`,
      ].join("\n"),
    });
  });

  const todo = (at: number, titel: string, termin: number, beschreibung = "") =>
    on(at, () => run("aufgabe_anlegen", { titel, termin: day(termin), beschreibung }));
  todo(80, "Zwischenrechnung an die Bank schicken", 92);
  command(91, "aufgabe_erledigen", { aufgabe: "Zwischenrechnung an die Bank schicken", datum: day(91) });
  on(96, () =>
    run("aufgabe_anlegen", {
      titel: "Aufstellort der Wärmepumpe klären",
      termin: day(98),
      beschreibung: `Mit dem Nachbarn sprechen, siehe ${position("Sanitär und Heizung")}.`,
    }),
  );
  todo(97, "Termin für das Fensteraufmaß bestätigen", 106);

  try {
    for (const step of steps.sort((a, b) => a.at - b.at)) {
      // Nachmittags, und nie später als jetzt.
      now = new Date(Math.min(Date.parse(`${day(step.at)}T15:00:00Z`), Date.now()));
      await step.action();
    }
  } finally {
    app.close();
  }
}
