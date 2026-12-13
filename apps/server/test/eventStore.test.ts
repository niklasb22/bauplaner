import { spawn } from "node:child_process";
import path from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { EventStore } from "../src/eventStore.ts";
import { closeApp, openApp, tempDir, UI } from "./helpers.ts";

const meta = { source: "ui", correlationId: "test" } as const;
const input = (id: string, streamId: string, expectedVersion?: number) => ({
  id,
  streamId,
  type: "ProjectSettingsChanged",
  schemaVersion: 1,
  data: { name: id },
  expectedVersion,
});

describe("Ereignisspeicher", () => {
  it("verbietet Ändern, Löschen und Ersetzen gespeicherter Ereignisse", async () => {
    const file = path.join(await tempDir(), "events.db");
    const store = new EventStore(file);
    store.append([input("a", "project")], meta);
    store.close();

    const db = new Database(file);
    const unchangeable = /unveränderlich/;
    expect(() => db.exec("UPDATE events SET data = '{}'")).toThrow(unchangeable);
    expect(() => db.exec("DELETE FROM events")).toThrow(unchangeable);
    expect(() =>
      db.exec("INSERT OR REPLACE INTO events VALUES (1,'x','project',1,'t',1,'{}','{}','')"),
    ).toThrow(unchangeable);
    expect(db.prepare("SELECT id FROM events").all()).toEqual([{ id: "a" }]);
    db.close();
  });

  it("lehnt veraltete Versionen ab und schreibt dann gar nichts", async () => {
    const store = new EventStore(path.join(await tempDir(), "events.db"));
    store.append([input("a", "project", 0)], meta);
    expect(() => store.append([input("b", "other"), input("c", "project", 0)], meta)).toThrow(
      /Zwischenzeitlich geändert/,
    );
    expect(store.readAll().map((e) => e.id)).toEqual(["a"]);
    store.close();
  });

  it("meldet Konflikte auch über die Befehlsschicht", async () => {
    const app = await openApp();
    app.execute("einstellungen_aendern", { name: "Haus A", erwarteteVersion: 0 }, UI);
    expect(() => app.execute("einstellungen_aendern", { name: "Haus B", erwarteteVersion: 0 }, UI)).toThrow(
      /Zwischenzeitlich/,
    );
  });

  it("stellt denselben Zustand nach einem Neustart wieder her", async () => {
    const dir = await tempDir();
    const app = await openApp(dir);
    app.execute("einstellungen_aendern", { name: "Haus A", projektstart: "2027-03-01" }, UI);
    const before = app.query("projekt_uebersicht", {});
    closeApp(app);
    expect((await openApp(dir)).query("projekt_uebersicht", {})).toEqual(before);
  });

  it("bleibt nach einem harten Prozessabbruch beim Schreiben konsistent", async () => {
    const file = path.join(await tempDir(), "events.db");
    const writer = spawn(
      process.execPath,
      ["--import", "tsx", path.join(import.meta.dirname, "crashWriter.ts"), file],
      { stdio: ["ignore", "pipe", "inherit"], cwd: path.join(import.meta.dirname, "..") },
    );
    let confirmed = 0;
    await new Promise<void>((resolve, reject) => {
      writer.on("exit", (code) => reject(new Error(`Schreiber beendet: ${code}`)));
      writer.stdout.on("data", (chunk) => {
        for (const line of String(chunk).split("\n").filter(Boolean)) confirmed = Number(line);
        if (confirmed >= 20) {
          writer.removeAllListeners("exit");
          writer.on("exit", () => resolve());
          writer.kill("SIGKILL");
        }
      });
    });

    const db = new Database(file);
    expect(db.pragma("integrity_check", { simple: true })).toBe("ok");
    db.close();
    const store = new EventStore(file);
    const events = store.readAll();
    store.close();
    // Jede Transaktion schreibt zwei Ereignisse: nie ein halber Stapel, nie ein bestätigter verloren.
    expect(events.length % 2).toBe(0);
    expect(events.length).toBeGreaterThanOrEqual(confirmed * 2);
  });
});
