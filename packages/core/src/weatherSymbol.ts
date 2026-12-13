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
