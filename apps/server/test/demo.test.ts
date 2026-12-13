import fsp from "node:fs/promises";
import path from "node:path";
import type { CostDashboard, InvoiceInfo, Schedule, TimelineEntry } from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import { markDemoReady, prepareDemoDir } from "../src/demo/dir.ts";
import { seedDemo } from "../src/demo/seed.ts";
import { Bauplaner } from "../src/service.ts";
import { tempDir } from "./helpers.ts";

describe("Demoprojekt", () => {
  it("rührt weder das echte Datenverzeichnis noch fremde Ordner an", async () => {
    const root = await tempDir();
    const data = path.join(root, "data");
    await expect(prepareDemoDir(data, [data], true)).rejects.toThrow("echten Datenverzeichnis");
    await expect(prepareDemoDir(path.join(data, "demo"), [data], true)).rejects.toThrow("echten");
    await expect(prepareDemoDir(root, [data], true)).rejects.toThrow("echten");

    const foreign = path.join(root, "fremd");
    await fsp.mkdir(foreign);
    await fsp.writeFile(path.join(foreign, "wichtig.txt"), "x");
    await expect(prepareDemoDir(foreign, [data], true)).rejects.toThrow("nicht leer");
    expect(await fsp.readdir(foreign)).toEqual(["wichtig.txt"]);
  });

  it("befüllt einmal und setzt nur auf Wunsch neu auf", async () => {
    const root = await tempDir();
    const dir = path.join(root, "demo");
    const data = [path.join(root, "data")];
    expect(await prepareDemoDir(dir, data, false)).toBe(true);
    // Abgebrochenes Befüllen wird wiederholt.
    expect(await prepareDemoDir(dir, data, false)).toBe(true);
    await markDemoReady(dir);
    await fsp.writeFile(path.join(dir, "eigenes.txt"), "x");
    expect(await prepareDemoDir(dir, data, false)).toBe(false);
    expect(await prepareDemoDir(dir, data, true)).toBe(true);
    expect(await fsp.readdir(dir)).toHaveLength(1);
  });

  it("legt einen Bau mit Vergangenheit an", async () => {
    const dir = await tempDir();
    await seedDemo(dir);
    const app = await Bauplaner.open(dir);
    try {
      const costs = app.query("kosten_dashboard", {}) as CostDashboard;
      expect(costs.gesamt.bezahlt).toBeGreaterThan(0);
      expect(costs.ueberfaellig.anzahl).toBe(1);
      expect(costs.entwicklung.length).toBeGreaterThan(5);
      expect((app.query("rechnungen_lesen", {}) as InvoiceInfo[]).length).toBe(9);
      const schedule = app.query("terminplan_lesen", {}) as Schedule;
      expect(schedule.zeilen.some((r) => r.zyklus)).toBe(false);
      expect(schedule.zeilen.filter((r) => r.ueberfaellig)).toEqual([]);
      const documents = app.query("dokumente_lesen", {}) as { titel: string }[];
      expect(documents.map((entry) => entry.titel)).toContain("Küchenplan");
      expect((app.query("mails_lesen", {}) as unknown[]).length).toBeGreaterThan(0);
      expect((app.query("wissen_baum", {}) as unknown[]).length).toBeGreaterThan(0);
      const timeline = app.query("zeitachse_lesen", { limit: 500 }) as TimelineEntry[];
      expect(new Set(timeline.map((e) => e.zeitpunkt.slice(0, 10))).size).toBeGreaterThan(20);
    } finally {
      app.close();
    }
  }, 30_000);
});
