import type { GraphKind } from "@bauplaner/core";

export type Shape = "kreis" | "quadrat" | "raute" | "dreieck";

/**
 * Im Graphen liegt jede Art neben jeder anderen. Dafür sind nur drei Farben sicher unterscheidbar,
 * deshalb: Farbe für die Gruppe, Form für die Art, dazu die Beschriftung.
 */
const BAU = { light: "#257de0", dark: "#338ced" };
const GESCHAEFT = { light: "#f47230", dark: "#e76624" };
const AUFZEICHNUNG = { light: "#00b894", dark: "#00a888" };

export const STYLES: Record<GraphKind, { color: { light: string; dark: string }; shape: Shape }> = {
  position: { color: BAU, shape: "kreis" },
  plan: { color: BAU, shape: "dreieck" },
  kontakt: { color: GESCHAEFT, shape: "kreis" },
  rechnung: { color: GESCHAEFT, shape: "quadrat" },
  angebot: { color: GESCHAEFT, shape: "raute" },
  tag: { color: AUFZEICHNUNG, shape: "kreis" },
  notiz: { color: AUFZEICHNUNG, shape: "quadrat" },
  dokument: { color: AUFZEICHNUNG, shape: "raute" },
  mail: { color: AUFZEICHNUNG, shape: "dreieck" },
  wissen: { color: BAU, shape: "quadrat" },
  aufgabe: { color: GESCHAEFT, shape: "dreieck" },
};

const POINTS: Record<Exclude<Shape, "kreis">, [number, number][]> = {
  quadrat: [
    [-0.85, -0.85],
    [0.85, -0.85],
    [0.85, 0.85],
    [-0.85, 0.85],
  ],
  raute: [
    [0, -1.2],
    [1.2, 0],
    [0, 1.2],
    [-1.2, 0],
  ],
  dreieck: [
    [0, -1.2],
    [1.15, 0.85],
    [-1.15, 0.85],
  ],
};

export function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, x: number, y: number, r: number) {
  ctx.beginPath();
  if (shape === "kreis") ctx.arc(x, y, r, 0, 2 * Math.PI);
  else {
    for (const [i, [px, py]] of POINTS[shape].entries()) {
      ctx[i ? "lineTo" : "moveTo"](x + px * r, y + py * r);
    }
    ctx.closePath();
  }
  ctx.fill();
}

/** Dieselbe Form als Symbol für Legende und Listen. */
export function ShapeIcon({ kind, dark }: { kind: GraphKind; dark: boolean }) {
  const { color, shape } = STYLES[kind];
  const fill = dark ? color.dark : color.light;
  return (
    <svg width={12} height={12} viewBox="-1.3 -1.3 2.6 2.6" aria-hidden="true" style={{ flexShrink: 0 }}>
      {shape === "kreis" ? (
        <circle r={1} fill={fill} />
      ) : (
        <polygon points={POINTS[shape].map((p) => p.join(",")).join(" ")} fill={fill} />
      )}
    </svg>
  );
}
