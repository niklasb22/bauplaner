import fs from "node:fs";
import path from "node:path";
import { APP_VERSION } from "./config.ts";
import { gitStand } from "./git.mjs";

export interface BuildInfo {
  version: string;
  tag: string | null;
  commit: string | null;
}

/** Im Build liegt der Stand als Datei daneben, in der Entwicklung wird Git direkt gefragt. */
export function buildInfo(dir = import.meta.dirname): BuildInfo {
  const file = path.join(dir, "version.json");
  const stand = fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, "utf8")) as Omit<BuildInfo, "version">)
    : gitStand(dir);
  return { version: APP_VERSION, tag: stand.tag, commit: stand.commit };
}
