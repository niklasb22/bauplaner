import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { afterEach } from "vitest";
import { Bauplaner } from "../src/service.ts";
import type { WeatherProvider } from "../src/weather.ts";

const dirs: string[] = [];
const apps: Bauplaner[] = [];

afterEach(async () => {
  for (const app of apps.splice(0)) app.close();
  for (const dir of dirs.splice(0)) await fsp.rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

export async function tempDir(): Promise<string> {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "bauplaner-test-"));
  dirs.push(dir);
  return dir;
}

export async function openApp(dir?: string): Promise<Bauplaner> {
  const app = await Bauplaner.open(dir ?? (await tempDir()));
  apps.push(app);
  return app;
}

export function closeApp(app: Bauplaner): void {
  app.close();
  apps.splice(apps.indexOf(app), 1);
}

export const UI = { source: "ui" } as const;

export const addText = (app: Bauplaner, content: string, name = "notiz.txt") =>
  app.addFile({ stream: Readable.from([Buffer.from(content)]), name, mimeType: "text/plain" }, UI);

export async function saveBackup(app: Bauplaner, target: string): Promise<string> {
  await pipeline(await app.backupStream(), fs.createWriteStream(target));
  return target;
}

/** Wetterdienst ohne Netz. `fail` simuliert einen Ausfall, `calls` zählt die Abrufe. */
export function fakeWeather() {
  const fake = {
    calls: [] as string[],
    fail: false,
    tMax: 12,
    provider: undefined as unknown as WeatherProvider,
  };
  fake.provider = {
    async fetchDay(_location, date) {
      fake.calls.push(date);
      if (fake.fail) throw new Error("kein Netz");
      return { condition: "Regen", tMin: 3, tMax: fake.tMax, precipitationMm: 4.5, windMaxKmh: 20 };
    },
    async search(name) {
      return [{ name, region: "Testland", latitude: 52.4, longitude: 13.1 }];
    },
  };
  return fake;
}
