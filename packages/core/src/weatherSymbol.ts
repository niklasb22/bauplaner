// Welches Symbol zu einer Wetterlage gehört. Sie ist freier Text: von Open-Meteo oder von Hand.

export type WeatherSymbol =
  | "sonne"
  | "heiter"
  | "wolke"
  | "nebel"
  | "niesel"
  | "regen"
  | "schnee"
  | "gewitter"
  | "wind";

/** Das Auffälligste zuerst: „sonnig, später Gewitter“ zeigt das Gewitter. */
const RULES: [WeatherSymbol, RegExp][] = [
  ["gewitter", /gewitter|blitz|donner|unwetter/],
  ["schnee", /schnee|graupel|hagel/],
  ["niesel", /niesel/],
  ["regen", /regen|schauer|regnerisch/],
  ["nebel", /nebel|neblig|dunst|diesig/],
  ["wind", /sturm|stürmisch|böen|windig/],
  ["heiter", /heiter|leicht bewölkt|wolkig|sonne.*wolke|wechselhaft/],
  ["wolke", /bedeckt|bewölkt|trüb|grau|wolke/],
  ["sonne", /sonn|klar|heiß/],
];

export function weatherSymbol(condition: string): WeatherSymbol | null {
  const text = condition.toLocaleLowerCase("de");
  return RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

export const weatherColors: Record<WeatherSymbol, string> = {
  sonne: "#e8a100",
  heiter: "#d9920b",
  wolke: "#7b8794",
  nebel: "#7b8794",
  niesel: "#2b82d9",
  regen: "#1c6fc4",
  schnee: "#3ba7c9",
  gewitter: "#7048c8",
  wind: "#5c6b7a",
};

/** Sonne hinter Wolke, dafür hat die Symbolsammlung nichts. Linien im Raster 24 × 24. */
export const sunCloudPaths = [
  "M8 3v1.5M3.5 8H5M4.8 4.8l1 1M11.2 4.8l-1 1M6 10.5a3 3 0 1 1 5-3",
  "M10 20a4 4 0 0 1-.4-8a5 5 0 0 1 9.4 1.6a3.3 3.3 0 0 1-.7 6.4z",
];
