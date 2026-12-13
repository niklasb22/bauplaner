import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const dataDir = process.env.E2E_DATA_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), "bauplaner-e2e-"));
process.env.E2E_DATA_DIR = dataDir;
// Unter Windows ist Edge vorhanden, es muss kein Browser heruntergeladen werden.
const channel = process.platform === "win32" ? "msedge" : undefined;

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3199", channel, locale: "de-DE" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel } },
    { name: "handy", use: { ...devices["Pixel 7"], channel } },
  ],
  webServer: [
    { command: "node e2e/fakeWeather.mjs 3198", port: 3198 },
    {
      command: "node apps/server/dist/main.js",
      url: "http://127.0.0.1:3199/health",
      env: {
        BAUPLANER_DATA_DIR: dataDir,
        BAUPLANER_PORT: "3199",
        BAUPLANER_WEATHER_FORECAST_URL: "http://127.0.0.1:3198/forecast",
        BAUPLANER_WEATHER_ARCHIVE_URL: "http://127.0.0.1:3198/archive",
        BAUPLANER_GEOCODING_URL: "http://127.0.0.1:3198/search",
      },
    },
  ],
});
