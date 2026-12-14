import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";
import { APP_VERSION, loadConfig } from "../src/config.ts";
import { createHttpServer } from "../src/http.ts";
import { WeatherService } from "../src/weather.ts";
import { fakeWeather, openApp, tempDir } from "./helpers.ts";

let close: (() => Promise<unknown>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

async function start(env: Record<string, string> = {}) {
  const app = await openApp();
  const config = loadConfig({ BAUPLANER_WEB_DIR: await tempDir(), ...env });
  const server = await createHttpServer(app, config, new WeatherService(app, fakeWeather().provider));
  await server.listen({ host: "127.0.0.1", port: 0 });
  close = () => server.close();
  const url = `http://127.0.0.1:${(server.server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(url + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  return { app, url, post };
}

describe("HTTP", () => {
  it("ändert und liest über REST, meldet Konflikte und Eingabefehler", async () => {
    const { url, post } = await start();
    expect((await fetch(`${url}/health`)).status).toBe(200);
    const version = await (await fetch(`${url}/api/version`)).json();
    expect(version).toMatchObject({ version: APP_VERSION, commit: expect.stringMatching(/^[0-9a-f]{10}$/) });

    const ok = await post("/api/befehle/einstellungen_aendern", { name: "Haus A", erwarteteVersion: 0 });
    expect(await ok.json()).toEqual({ geaendert: true, standSeq: 1 });

    const stale = await post("/api/befehle/einstellungen_aendern", { name: "B", erwarteteVersion: 0 });
    expect(stale.status).toBe(409);
    const typo = await post("/api/befehle/einstellungen_aendern", { nmae: "B" });
    expect(typo.status).toBe(400);
    expect((await post("/api/befehle/gibt_es_nicht", {})).status).toBe(404);

    const timeline = await (await post("/api/abfragen/zeitachse_lesen", {})).json();
    expect(timeline).toMatchObject([
      { quelle: "ui", text: "Projektname von „Mein Hausbau“ auf „Haus A“ geändert" },
    ]);
  });

  it("weist Anfragen fremder Webseiten ab", async () => {
    const { url, post } = await start();
    const foreign = await post("/api/befehle/einstellungen_aendern", {}, { origin: "http://böse.example" });
    expect(foreign.status).toBe(403);
    const crossSite = await fetch(`${url}/api/wiederherstellen`, {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
      body: new FormData(),
    });
    expect(crossSite.status).toBe(403);
    const own = await post("/api/abfragen/projekt_uebersicht", {}, { origin: url });
    expect(own.status).toBe(200);
  });

  it("lässt mit Host-Liste nur bekannte Hosts zu, den Healthcheck aber immer", async () => {
    const { url } = await start({ BAUPLANER_ALLOWED_HOSTS: "bau.example:3000" });
    expect((await fetch(`${url}/api/version`)).status).toBe(403);
    // Der Healthcheck im Container fragt 127.0.0.1 an, nicht den eingetragenen Namen.
    expect((await fetch(`${url}/health`)).status).toBe(200);
  });

  it("speichert Dateien, liefert Backup und spielt es wieder ein", async () => {
    const { url, post } = await start();
    const form = new FormData();
    form.append("datei", new Blob(["<script>alert(1)</script>"], { type: "text/html" }), "böse.html");
    const file = await (await fetch(`${url}/api/dateien`, { method: "POST", body: form })).json();

    const download = await fetch(`${url}/api/dateien/${file.hash}`);
    // HTML darf nie im Ursprung der App ausgeführt werden.
    expect(download.headers.get("content-type")).toBe("application/octet-stream");
    expect(download.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(await download.text()).toBe("<script>alert(1)</script>");

    const zip = await (await fetch(`${url}/api/backup`)).blob();
    await post("/api/befehle/einstellungen_aendern", { name: "Danach" });
    const upload = new FormData();
    upload.append("datei", zip, "backup.zip");
    const restored = await fetch(`${url}/api/wiederherstellen`, { method: "POST", body: upload });
    expect(restored.status).toBe(200);
    const overview = await (await post("/api/abfragen/projekt_uebersicht", {})).json();
    expect(overview).toMatchObject({ name: "Mein Hausbau", anzahlDateien: 1 });
  });
});

describe("MCP", () => {
  it("bietet dieselben Werkzeuge an und kennzeichnet Änderungen als MCP", async () => {
    const { url } = await start();
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));

    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(
      expect.arrayContaining(["position_anlegen", "kontakt_anlegen", "positionen_lesen", "zeitachse_lesen"]),
    );

    const created = await client.callTool({ name: "position_anlegen", arguments: { name: "Rohbau" } });
    expect(JSON.parse((created.content as { text: string }[])[0]!.text)).toMatchObject({ geaendert: true });

    await client.callTool({ name: "einstellungen_aendern", arguments: { projektstart: "2027-03-01" } });
    const conflict = await client.callTool({
      name: "einstellungen_aendern",
      arguments: { name: "X", erwarteteVersion: 0 },
    });
    expect(conflict.isError).toBe(true);

    const result = await client.callTool({ name: "zeitachse_lesen", arguments: {} });
    const [entry] = JSON.parse((result.content as { text: string }[])[0]!.text);
    expect(entry).toMatchObject({
      quelle: "mcp",
      text: "Projektstart von nicht gesetzt auf 01.03.2027 geändert",
    });
    await client.close();
  });
});

describe("MCP-Zusatzwerkzeuge", () => {
  it("lädt Bilder hoch, liest sie, sucht Orte und ruft Wetter ab", async () => {
    const { url } = await start();
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      return result as { isError?: boolean; content: { type: string; text: string; mimeType?: string }[] };
    };
    const json = async (name: string, args: Record<string, unknown>) =>
      JSON.parse((await call(name, args)).content[0]!.text);

    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const file = await json("datei_hochladen", { name: "a.png", mimeType: "image/png", inhaltBase64: png });
    expect((await call("datei_lesen", { hash: file.hash })).content[0]).toMatchObject({
      type: "image",
      mimeType: "image/jpeg",
    });
    expect(await json("ort_suchen", { name: "Testort" })).toMatchObject([{ name: "Testort" }]);

    // Ohne Baustellenort gibt es eine verständliche Meldung statt eines Absturzes.
    expect((await call("wetter_abrufen", { datum: "2026-05-04" })).isError).toBe(true);
    await json("einstellungen_aendern", { ort: { name: "Testort", breite: 52, laenge: 13 } });
    await json("wetter_abrufen", { datum: "2026-05-04" });
    await json("tagebuch_schreiben", { datum: "2026-05-04", text: "Über MCP" });
    expect(await json("tagebuch_lesen", { datum: "2026-05-04" })).toMatchObject({
      eintrag: { text: "Über MCP" },
      wetter: { condition: "Regen" },
    });
    // Die Suche über alles, auch ohne Umlaut geschrieben.
    expect(await json("alles_suchen", { anfrage: "ueber mcp" })).toEqual([
      expect.objectContaining({
        art: "tag",
        id: "2026-05-04",
        titel: "Tagebuch 04.05.2026",
        auszug: "Über MCP",
      }),
    ]);
    await client.close();
  });
});
