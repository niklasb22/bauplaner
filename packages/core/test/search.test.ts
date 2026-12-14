import { describe, expect, it } from "vitest";
import { foldTerm, markTerms, searchExcerpt } from "../src/search.ts";

describe("Suchtreffer", () => {
  it("faltet Umlaute und Akzente", () => {
    expect(foldTerm("Müller-Straße")).toBe("muller-strasse");
    expect(foldTerm("Café")).toBe("cafe");
  });

  it("markiert ganze Wörter im Original, auch über Umlaute hinweg", () => {
    expect(markTerms("Müller Bau, Dachdämmung", ["muller", "dammung"])).toEqual([
      { text: "Müller", treffer: true },
      { text: " Bau, Dach" },
      { text: "dämmung", treffer: true },
    ]);
    // Kurze Begriffe nur am Wortanfang.
    expect(markTerms("Ober EG", ["eg"])).toEqual([{ text: "Ober " }, { text: "EG", treffer: true }]);
  });

  it("schneidet den Auszug um den ersten Treffer zu", () => {
    const text = `${"Vorher ".repeat(40)}Hier steht der Ringanker.\n${"Nachher ".repeat(40)}`;
    const parts = searchExcerpt(text, ["ringanker"], 80);
    const flat = parts.map((p) => p.text).join("");
    expect(flat.startsWith("… ")).toBe(true);
    expect(flat.endsWith(" …")).toBe(true);
    expect(parts.filter((p) => p.treffer).map((p) => p.text)).toEqual(["Ringanker"]);
    expect(searchExcerpt("kurz", ["nichts"])).toEqual([{ text: "kurz" }]);
    expect(searchExcerpt("", ["x"])).toEqual([]);
  });
});
