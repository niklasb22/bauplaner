import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";
import { createHttpServer } from "../src/http.ts";
import { openApp, tempDir } from "./helpers.ts";

let close: (() => Promise<unknown>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

async function start() {
  const app = await openApp();
  const config = loadConfig({ BAUPLANER_WEB_DIR: await tempDir() });
  const server = await createHttpServer(app, config);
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
