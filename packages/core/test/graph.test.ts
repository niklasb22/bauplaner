import { describe, expect, it } from "vitest";
import { graph } from "../src/graph.ts";
import { initialState, type Position } from "../src/state.ts";

const id = (n: number) => `00000000-0000-7000-8000-00000000000${n}`;
const position = (n: number, changes: Partial<Position> = {}): Position => ({
  id: id(n),
  name: `P${n}`,
  description: "",
  parentId: null,
  status: "geplant",
  progress: 0,
  durationDays: null,
  contactId: null,
  selfPerformed: false,
  earliestStart: null,
  actualStart: null,
  actualEnd: null,
  predecessors: [],
  archived: false,
  ...changes,
});

describe("Graph", () => {
  it("verbindet jeden Tag mit dem vorherigen und dem nächsten", () => {
    const state = initialState();
    for (const date of ["2027-05-09", "2027-05-01", "2027-05-03"]) {
      state.diary.set(date, { date, text: "x", fields: {}, archived: false });
    }
    expect(graph(state).kanten).toEqual([
      ["tag:2027-05-01", "tag:2027-05-03"],
      ["tag:2027-05-03", "tag:2027-05-09"],
    ]);
  });

  it("verbindet Struktur, Verweise und Tagebuch, ohne Kanten ins Leere", () => {
    const state = initialState();
    for (const p of [position(1), position(2, { parentId: id(1) }), position(3, { archived: true })]) {
      state.positions.set(p.id, p);
    }
    const text = `[a](pos:${id(2)}) [nochmal](pos:${id(2)}) [weg](pos:${id(3)})`;
    state.diary.set("2027-05-01", { date: "2027-05-01", text, fields: {}, archived: false });

    const { knoten, kanten } = graph(state);
    expect(knoten.map((n) => n.id).sort()).toEqual([
      `position:${id(1)}`,
      `position:${id(2)}`,
      "tag:2027-05-01",
    ]);
    expect(kanten).toEqual([
      [`position:${id(1)}`, `position:${id(2)}`],
      ["tag:2027-05-01", `position:${id(2)}`],
    ]);
  });
});
