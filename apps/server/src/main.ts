import { Cron } from "croner";
import { loadConfig } from "./config.ts";
import { createHttpServer } from "./http.ts";
import { Bauplaner } from "./service.ts";
import { OpenMeteo, WeatherService } from "./weather.ts";

const config = loadConfig();
const app = await Bauplaner.open(config.dataDir);
const weather = new WeatherService(app, new OpenMeteo(config.weatherUrls));
weather.watch();
const server = await createHttpServer(app, config, weather);
// Stündlich nachholen: vorläufiges Wetter vom Vortag und frühere Fehlschläge.
const weatherJob = new Cron("15 * * * *", { protect: true }, () => weather.updateMissing());

const backup = async () => {
  try {
    console.log(`Backup erstellt: ${await app.autoBackup(config.backupKeep)}`);
  } catch (error) {
    console.error("Automatisches Backup fehlgeschlagen:", error);
  }
};

let job: Cron | undefined;
if (config.backupCron) {
  job = new Cron(config.backupCron, { timezone: "Europe/Berlin", protect: true }, backup);
  // War der Server zur geplanten Zeit aus, wird das Backup beim Start nachgeholt.
  const last = await app.lastAutoBackup();
  if (!last || Date.now() - last.getTime() > 24 * 60 * 60 * 1000) await backup();
}

await server.listen({ host: config.host, port: config.port });
console.log(`Bauplaner läuft auf http://${config.host}:${config.port} (Daten: ${config.dataDir})`);

void weather.updateMissing();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    job?.stop();
    weatherJob.stop();
    await server.close();
    app.close();
    process.exit(0);
  });
}
