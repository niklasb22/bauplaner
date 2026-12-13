import { berlinDate, DomainError, type Location, type WeatherData } from "@bauplaner/core";
import type { Bauplaner, Origin } from "./service.ts";

export interface Place extends Location {
  region: string;
}

export interface WeatherProvider {
  fetchDay(location: Location, date: string): Promise<WeatherData>;
  search(name: string): Promise<Place[]>;
}

export interface OpenMeteoUrls {
  forecast: string;
  archive: string;
  geocoding: string;
}

export const OPEN_METEO: OpenMeteoUrls = {
  forecast: "https://api.open-meteo.com/v1/forecast",
  archive: "https://archive-api.open-meteo.com/v1/archive",
  geocoding: "https://geocoding-api.open-meteo.com/v1/search",
};

/** Wetterlage nach WMO-Code. */
export function weatherCondition(code: number | null | undefined): string {
  if (code === null || code === undefined) return "unbekannt";
  if (code === 0) return "klar";
  if (code <= 2) return "heiter";
  if (code === 3) return "bedeckt";
  if (code <= 48) return "Nebel";
  if (code <= 57) return "Nieselregen";
  if (code <= 67) return "Regen";
  if (code <= 77) return "Schnee";
  if (code <= 82) return "Regenschauer";
  if (code <= 86) return "Schneeschauer";
  return "Gewitter";
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Die Vorhersage-API liefert auch die letzten Wochen, ältere Tage nur das Archiv. */
const FORECAST_PAST_DAYS = 80;

interface OpenMeteoResponse {
  daily?: Record<string, (number | null)[]>;
  results?: Record<string, unknown>[];
}

/** Kostenlos und ohne Schlüssel. Übertragen werden nur Koordinaten und Datum bzw. der Suchbegriff. */
export class OpenMeteo implements WeatherProvider {
  constructor(private readonly urls: OpenMeteoUrls = OPEN_METEO) {}

  async fetchDay(location: Location, date: string): Promise<WeatherData> {
    const age = (Date.parse(berlinDate()) - Date.parse(date)) / DAY_MS;
    const base = age > FORECAST_PAST_DAYS ? this.urls.archive : this.urls.forecast;
    const body = await this.get(base, {
      latitude: String(location.latitude),
      longitude: String(location.longitude),
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max",
      timezone: "Europe/Berlin",
      start_date: date,
      end_date: date,
    });
    const value = (key: string): number | null => body.daily?.[key]?.[0] ?? null;
    const data = {
      condition: weatherCondition(value("weather_code")),
      tMin: value("temperature_2m_min"),
      tMax: value("temperature_2m_max"),
      precipitationMm: value("precipitation_sum"),
      windMaxKmh: value("wind_speed_10m_max"),
    };
    if (data.tMin === null && data.tMax === null) throw new Error(`Noch keine Wetterdaten für ${date}`);
    return data;
  }

  async search(name: string): Promise<Place[]> {
    const body = await this.get(this.urls.geocoding, { name, language: "de", count: "8" });
    return (body.results ?? []).map((r) => ({
      name: String(r.name),
      region: [r.admin1, r.country].filter(Boolean).join(", "),
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
    }));
  }

  private async get(base: string, params: Record<string, string>) {
    const url = new URL(base);
    url.search = new URLSearchParams(params).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`Wetterdienst antwortet mit ${response.status}`);
    return (await response.json()) as OpenMeteoResponse;
  }
}

/** Nach einem Fehlschlag wird derselbe Tag erst nach dieser Zeit wieder versucht. */
const RETRY_MS = 10 * 60 * 1000;

export class WeatherService {
  private running: Promise<void> | undefined;
  private again = false;
  private readonly failed = new Map<string, number>();

  constructor(
    private readonly app: Bauplaner,
    private readonly provider: WeatherProvider,
  ) {}

  /** Lädt nach jeder Änderung fehlendes Wetter nach, ohne die Änderung selbst aufzuhalten. */
  watch(): () => void {
    return this.app.onChange(() => void this.updateMissing());
  }

  async search(name: string): Promise<Place[]> {
    try {
      return await this.provider.search(name);
    } catch (error) {
      console.warn("Ortssuche fehlgeschlagen:", (error as Error).message);
      throw new DomainError("ungueltig", "Die Ortssuche ist gerade nicht erreichbar.");
    }
  }

  /** Fehlendes und vorläufiges Wetter nachholen. Parallele Aufrufe laufen nacheinander. */
  updateMissing(): Promise<void> {
    this.again = true;
    this.running ??= (async () => {
      while (this.again) {
        this.again = false;
        await this.pass();
      }
    })().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async pass(): Promise<void> {
    for (const { date, location } of this.app.weatherDue()) {
      if (Date.now() - (this.failed.get(date) ?? 0) < RETRY_MS) continue;
      try {
        const data = await this.provider.fetchDay(location, date);
        // Inzwischen kann der Wert von Hand eingetragen worden sein.
        if (!this.app.weatherDue().some((due) => due.date === date)) continue;
        await this.app.recordWeather(date, data, { source: "system" });
        this.failed.delete(date);
      } catch (error) {
        this.failed.set(date, Date.now());
        console.warn(`Wetter für ${date} nicht geladen:`, (error as Error).message);
      }
    }
  }

  /** Ausdrücklich angeforderter Abruf, überschreibt auch Korrekturen. */
  async fetchNow(date: string, origin: Origin) {
    const location = this.app.location();
    if (!location) throw new DomainError("ungueltig", "Es ist noch kein Baustellenort eingestellt.");
    if (date > berlinDate()) throw new DomainError("ungueltig", "Für künftige Tage gibt es kein Wetter.");
    let data: WeatherData;
    try {
      data = await this.provider.fetchDay(location, date);
    } catch (error) {
      console.warn(`Wetter für ${date} nicht geladen:`, (error as Error).message);
      throw new DomainError("ungueltig", "Der Wetterdienst ist gerade nicht erreichbar.");
    }
    await this.app.recordWeather(date, data, origin);
    return data;
  }
}
