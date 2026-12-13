import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { afterEach } from "vitest";
import { Bauplaner } from "../src/service.ts";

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
