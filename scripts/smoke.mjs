// Rauchtest für eine laufende Installation: pnpm smoke http://server:3000 [http://frische-installation:3000]
//
// Er liest nur, außer beim PDF-Export (erzeugt eine Zwischendatei auf dem Server). Mit einer zweiten
// Adresse spielt er zusätzlich ein Backup der ersten in die zweite ein und vergleicht beide. Die zweite
// Installation muss leer sein: Ihr Datenstand wird dabei ersetzt.

const [source, target] = process.argv.slice(2).map((url) => url.replace(/\/$/, ""));
if (!source) {
  console.error("Aufruf: node scripts/smoke.mjs <Adresse> [Adresse einer leeren Installation]");
  process.exit(2);
}

let failed = false;
async function check(label, run) {
  try {
    const detail = await run();
    console.log(`ok      ${label}${detail ? ` (${detail})` : ""}`);
  } catch (error) {
    failed = true;
    console.error(`FEHLER  ${label}: ${error.message}`);
  }
}

async function request(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return response;
}

const post = (body, headers = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

const query = (base, name, input = {}) =>
  request(`${base}/api/abfragen/${name}`, post(input)).then((r) => r.json());

await check("Server läuft", async () => {
  const health = await (await request(`${source}/health`)).json();
  return `Version ${health.version}`;
});

await check("Oberfläche wird ausgeliefert", async () => {
  const html = await (await request(`${source}/`)).text();
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  if (!script) throw new Error("kein Skript in der Startseite");
  await request(`${source}${script}`);
});

await check("MCP antwortet", async () => {
  const response = await request(
    `${source}/mcp`,
    post({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { accept: "application/json, text/event-stream" }),
  );
  const { result } = await response.json();
  return `${result.tools.length} Werkzeuge`;
});

await check("PDF-Export", async () => {
  const sections = ["deckblatt", "inhalt", "positionen", "terminplan", "kosten", "tagebuch"];
  let job = await (await request(`${source}/api/export`, post({ abschnitte: sections }))).json();
  const id = job.id;
  while (job.status === "laeuft") {
    await new Promise((resolve) => setTimeout(resolve, 500));
    job = await (await request(`${source}/api/export/${id}`)).json();
  }
  if (job.status !== "fertig") throw new Error(job.fehler);
  const pdf = await (await request(`${source}/api/export/${id}/datei`)).arrayBuffer();
  return `${Math.round(pdf.byteLength / 1024)} KB`;
});

let backup;
await check("Backup herunterladen", async () => {
  backup = await (await request(`${source}/api/backup`)).blob();
  return `${Math.round(backup.size / 1024)} KB`;
});

if (target && backup) {
  const views = [
    ["positionen_lesen"],
    ["terminplan_lesen"],
    ["kosten_dashboard"],
    ["rechnungen_lesen", { mitArchivierten: true }],
    ["kontakte_lesen", { mitArchivierten: true }],
    ["tagebuch_liste", { limit: 2000 }],
    ["zeitachse_lesen", { limit: 500 }],
  ];
  await check("Zielinstallation ist leer", async () => {
    const timeline = await query(target, "zeitachse_lesen", { limit: 1 });
    if (timeline.length > 0) throw new Error("Sie enthält schon Daten und wird nicht überschrieben.");
  });
  if (!failed) {
    await check("Backup auf frischer Installation einspielen", async () => {
      const form = new FormData();
      form.append("datei", backup, "backup.zip");
      const result = await (
        await request(`${target}/api/wiederherstellen`, { method: "POST", body: form })
      ).json();
      return `${result.ereignisse} Änderungen`;
    });
    await check("Beide Installationen zeigen dasselbe", async () => {
      for (const [name, input] of views) {
        const [a, b] = await Promise.all([query(source, name, input), query(target, name, input)]);
        if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`Unterschied bei ${name}`);
      }
      return `${views.length} Ansichten verglichen`;
    });
  }
}

process.exit(failed ? 1 : 0);
