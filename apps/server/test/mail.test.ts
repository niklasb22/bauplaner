import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import type { ContactDetail, DiaryDay, DocumentDetail, MailThread, Warning } from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";
import { createHttpServer } from "../src/http.ts";
import { WeatherService } from "../src/weather.ts";
import { fakeWeather, openApp, tempDir, UI } from "./helpers.ts";

const eml = (headers: string[], body: string[]) =>
  Buffer.from([...headers, "MIME-Version: 1.0", ...body, ""].join("\r\n"));

const first = eml(
  [
    "Message-ID: <1@example.de>",
    "From: =?utf-8?q?K=C3=BCchenbau?= <info@example.de>",
    "To: Bau <bau@example.de>",
    "Subject: =?utf-8?q?Angebot_K=C3=BCche?=",
    // Kurz nach Mitternacht in Berlin: Der Tag richtet sich nach der Baustelle, nicht nach UTC.
    "Date: Mon, 26 Apr 2027 22:30:00 +0000",
    'Content-Type: multipart/mixed; boundary="x"',
  ],
  [
    "",
    "--x",
    "Content-Type: text/html; charset=utf-8",
    "",
    '<p>Guten Tag,</p><p>anbei das Angebot.</p><img src="https://example.invalid/pixel.gif">',
    "--x",
    "Content-Type: text/plain; name=mass.txt",
    "Content-Disposition: attachment; filename=mass.txt",
    "",
    "3,20 m",
    "--x--",
  ],
);
const reply = eml(
  [
    "Message-ID: <2@example.de>",
    "In-Reply-To: <1@example.de>",
    "From: Bau <bau@example.de>",
    "To: info@example.de",
    "Subject: AW: Angebot",
    "Date: Wed, 28 Apr 2027 10:00:00 +0200",
    "Content-Type: text/plain; charset=utf-8",
  ],
  ["", "Passt."],
);

describe("E-Mails", () => {
  it("werden dem Bauherrn nicht über seine Adresse zugeordnet", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const file = await app.addFile(
      { stream: Readable.from([reply]), name: "antwort.eml", mimeType: "message/rfc822" },
      UI,
    );
    run("dokument_erfassen", { datei: file.hash });
    run("kontakt_anlegen", { name: "Familie", email: "bau@example.de", bauherr: true });
    run("kontakt_anlegen", { name: "Küchenbau", email: "info@example.de" });

    const assigned = () =>
      (app.query("mails_lesen", {}) as MailThread[])[0]!.mails[0]!.kontakte.map((c) => c.name);
    const history = () => (app.query("kontakt_lesen", { kontakt: "Familie" }) as ContactDetail).verlauf;
    expect(assigned()).toEqual(["Küchenbau"]);
    expect(history()).toEqual([]);
    // Bekannt ist die Adresse trotzdem, sie wird nicht angemahnt.
    expect(app.query("warnungen_lesen", {}) as Warning[]).toEqual([]);

    run("kontakt_aendern", { kontakt: "Familie", bauherr: false });
    expect(assigned()).toEqual(["Familie", "Küchenbau"]);
    expect(history()).toHaveLength(1);
  });

  it("landen mit Betreff und Sendetag im Tagebuch und bilden Verläufe", async () => {
    const app = await openApp();
    const add = async (buffer: Buffer, name: string) => {
      const file = await app.addFile(
        { stream: Readable.from([buffer]), name, mimeType: "application/octet-stream" },
        UI,
      );
      return app.execute("dokument_erfassen", { datei: file.hash }, UI).id!;
    };
    await add(reply, "antwort.eml");
    const id = await add(first, "angebot.eml");
    await expect(add(first, "nochmal.eml")).rejects.toThrow("schon");

    const day = app.query("tagebuch_lesen", { datum: "2027-04-27" }) as DiaryDay;
    expect(day.mails).toEqual([
      { dokumentId: id, betreff: "Angebot Küche", von: "Küchenbau <info@example.de>" },
    ]);
    const threads = app.query("mails_lesen", {}) as MailThread[];
    expect(threads).toHaveLength(1);
    expect(threads[0]!.mails.map((m) => m.betreff)).toEqual(["Angebot Küche", "AW: Angebot"]);
    const detail = app.query("dokument_lesen", { dokument: id }) as DocumentDetail;
    expect(detail.verlauf).toHaveLength(2);

    const server = await createHttpServer(
      app,
      loadConfig({ BAUPLANER_WEB_DIR: await tempDir() }),
      new WeatherService(app, fakeWeather().provider),
    );
    await server.listen({ host: "127.0.0.1", port: 0 });
    try {
      const url = `http://127.0.0.1:${(server.server.address() as AddressInfo).port}`;
      const body = await (await fetch(`${url}/api/mails/${detail.datei.hash}`)).json();
      expect(body.text).toContain("anbei das Angebot.");
      expect(body.anhaenge).toEqual([{ nummer: 0, name: "mass.txt", mimeType: "text/plain", groesse: 6 }]);
      const attachment = await fetch(`${url}/api/mails/${detail.datei.hash}/anhang/0`);
      // Anhänge von außen werden nie als Seite der App angezeigt.
      expect(attachment.headers.get("content-disposition")).toContain("attachment");
      expect(await attachment.text()).toContain("3,20 m");
    } finally {
      await server.close();
    }
  });
});
