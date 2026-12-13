// pnpm demo: legt bei Bedarf ein Demoprojekt an und startet die App damit auf einem eigenen Port.
import path from "node:path";
import { loadConfig } from "../config.ts";
import { markDemoReady, prepareDemoDir } from "./dir.ts";
import { seedDemo } from "./seed.ts";

const root = path.join(import.meta.dirname, "../../../..");
const dir = path.resolve(process.env.BAUPLANER_DEMO_DIR ?? path.join(root, "demo-data"));
const realDataDirs = [path.join(root, "data"), loadConfig().dataDir];

try {
  if (await prepareDemoDir(dir, realDataDirs, process.argv.includes("--neu"))) {
    console.log("Demoprojekt wird angelegt …");
    await seedDemo(dir);
    await markDemoReady(dir);
  }
} catch (error) {
  console.error((error as Error).message);
  console.error("Läuft die Demo vielleicht noch in einem anderen Fenster?");
  process.exit(1);
}

// Erst hier auf das Demo-Verzeichnis umstellen, der Server liest seine Einstellungen beim Start.
process.env.BAUPLANER_DATA_DIR = dir;
process.env.BAUPLANER_PORT = process.env.BAUPLANER_DEMO_PORT ?? "3001";
process.env.BAUPLANER_BACKUP_CRON = "";
await import("../main.ts");
