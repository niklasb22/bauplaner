import path from "node:path";
import { OPEN_METEO, type OpenMeteoUrls } from "./weather.ts";

export const APP_VERSION = "1.2.0"; // x-release-please-version

export interface Config {
  dataDir: string;
  webDir: string;
  host: string;
  port: number;
  backupCron: string | null;
  backupKeep: number;
  allowedHosts: string[];
  weatherUrls: OpenMeteoUrls;
  /** Programmpfad für den PDF-Export; ohne Angabe wird selbst gesucht. */
  chromiumPath: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const backupKeep = Number(env.BAUPLANER_BACKUP_KEEP ?? 30);
  if (!Number.isInteger(backupKeep) || backupKeep < 1) {
    throw new Error("BAUPLANER_BACKUP_KEEP muss eine ganze Zahl ab 1 sein");
  }
  return {
    // import.meta.dirname ist apps/server/src (Entwicklung) bzw. apps/server/dist (Build)
    dataDir: path.resolve(env.BAUPLANER_DATA_DIR ?? path.join(import.meta.dirname, "../../../data")),
    webDir: path.resolve(env.BAUPLANER_WEB_DIR ?? path.join(import.meta.dirname, "../../web/dist")),
    host: env.BAUPLANER_HOST ?? "127.0.0.1",
    port: Number(env.BAUPLANER_PORT ?? 3000),
    backupCron: env.BAUPLANER_BACKUP_CRON === "" ? null : (env.BAUPLANER_BACKUP_CRON ?? "0 3 * * *"),
    backupKeep,
    allowedHosts: (env.BAUPLANER_ALLOWED_HOSTS ?? "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
    chromiumPath: env.BAUPLANER_CHROMIUM || undefined,
    weatherUrls: {
      forecast: env.BAUPLANER_WEATHER_FORECAST_URL ?? OPEN_METEO.forecast,
      archive: env.BAUPLANER_WEATHER_ARCHIVE_URL ?? OPEN_METEO.archive,
      geocoding: env.BAUPLANER_GEOCODING_URL ?? OPEN_METEO.geocoding,
    },
  };
}
