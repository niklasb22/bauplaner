import { describe, expect, it } from "vitest";
import { fuzzyItems, fuzzyOptions } from "../src/fuzzy.ts";

const labels = ["Rohbau › Mauerwerk", "Innenausbau › Küche", "Rohbau › Bodenplatte", "Müller Straßenbau"];
const find = (search: string) => fuzzyItems(labels, search, (label) => label);

describe("Auswahlsuche", () => {
  it("findet alle Suchbegriffe auch in anderer Reihenfolge und über Pfadebenen hinweg", () => {
    expect(find("  mauer   ROH ")).toEqual([labels[0]]);
    expect(find("Rohbau › Küche")).toEqual([]);
    expect(find("mwrk")).toEqual([labels[0]]);
    expect(find("erw")).toEqual([labels[0]]);
  });
  it("erkennt Umlaute, ß, Schreibvarianten und Tippfehler", () => {
    for (const search of ["mueller", "Muller", "strasse", "müllre", "mülxer", "mülller", "müler"]) {
      expect(find(search)).toEqual([labels[3]]);
    }
    expect(find("maurewerk")).toEqual([labels[0]]);
    expect(find("kueche")).toEqual([labels[1]]);
    expect(find("zzzz")).toEqual([]);
  });
  it("verwechselt Nummern nicht und sortiert vor dem Begrenzen", () => {
    const data = ["Haus 13", "Haus 12 › Küche", "Haus 12"];
    expect(fuzzyItems(data, "Haus 12", (x) => x, 1)).toEqual(["Haus 12"]);
    expect(fuzzyItems(data, "Haus 1234", (x) => x)).toEqual([]);
    expect(fuzzyItems(data, "  ", (x) => x)).toEqual(data);
  });
  it("behält Gruppen, IDs und deaktivierte Einträge bei", () => {
    const item = { label: "Bodenplatte", value: "42", disabled: true };
    const options = [
      { group: "Rohbau", items: [item] },
      { group: "Innen", items: [{ label: "Fliesen", value: "7" }] },
    ];
    expect(fuzzyOptions({ options, search: "bodenplate", limit: 30 })).toEqual([options[0]]);
  });
});
