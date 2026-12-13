import { describe, expect, it } from "vitest";
import { weatherSymbol } from "../src/weatherSymbol.ts";

describe("Wetter-Symbol", () => {
  it("kennt die Wetterlagen des Dienstes und übliche Eingaben", () => {
    const expected = {
      klar: "sonne",
      "Sonnig, kalt": "sonne",
      heiter: "heiter",
      "Leicht bewölkt": "heiter",
      bedeckt: "wolke",
      Bewölkt: "wolke",
      Nebel: "nebel",
      Nieselregen: "niesel",
      Regenschauer: "regen",
      Schneeschauer: "schnee",
      Gewitter: "gewitter",
      Sturmböen: "wind",
      unbekannt: null,
    };
    for (const [condition, symbol] of Object.entries(expected)) {
      expect(weatherSymbol(condition), condition).toBe(symbol);
    }
  });
});
