import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const dataDir = process.env.E2E_DATA_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), "bauplaner-e2e-"));
process.env.E2E_DATA_DIR = dataDir;
// Unter Windows ist Edge vorhanden, es muss kein Chromium heruntergeladen werden. Mit E2E_CHROMIUM=1 läuft
// wie in der CI der Chromium von Playwright (einmalig: pnpm exec playwright install chromium).
const channel = process.platform === "win32" && !process.env.E2E_CHROMIUM ? "msedge" : undefined;

// Die beiden großen Engines und beide Layouts: Chromium am Desktop (Chrome, Edge) mit allen Tests und WebKit
// auf dem iPhone (Safari, auf iOS jeder Browser) mit dem, was man auf der Baustelle braucht: Tests mit dem
// Tag @mobil. WebKit braucht einmalig: pnpm exec playwright install webkit
const browsers = {
  desktop: { use: { ...devices["Desktop Chrome"], channel } },
  iphone: { use: devices["iPhone 13"], grep: /@mobil/ },
};

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  // Hängt ein Browser, bricht der Lauf ab, statt ewig zu warten. Normal dauert er wenige Minuten.
  globalTimeout: 15 * 60_000,
  // In der CI: ein zweiter Versuch, bevor ein wackliger Test den Lauf rot macht (er steht dann als „flaky“
  // im Bericht), Zeiten je Test im Protokoll und Fehler als Anmerkung am Code.
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { locale: "de-DE" },
  projects: Object.entries(browsers).map(([name, project], i) => ({
    ...project,
    name,
    use: { ...project.use, baseURL: `http://127.0.0.1:${3191 + i}` },
  })),
  webServer: [
    { command: "node e2e/fakeWeather.mjs 3198", port: 3198 },
    // Je Browser ein eigener Server mit leeren Daten, damit die Läufe sich nicht in die Quere kommen.
    ...Object.keys(browsers).map((name, i) => ({
      command: "node apps/server/dist/main.js",
      url: `http://127.0.0.1:${3191 + i}/health`,
      env: {
        BAUPLANER_DATA_DIR: path.join(dataDir, name),
        BAUPLANER_PORT: String(3191 + i),
        BAUPLANER_WEATHER_FORECAST_URL: "http://127.0.0.1:3198/forecast",
        BAUPLANER_WEATHER_ARCHIVE_URL: "http://127.0.0.1:3198/archive",
        BAUPLANER_GEOCODING_URL: "http://127.0.0.1:3198/search",
      },
    })),
  ],
});
