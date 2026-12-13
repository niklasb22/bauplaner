// Beträge über die Zeit: eine Achse, Linien mit festen Farben je Größe (nicht je Reihenfolge).
// Direkt mit Recharts: Die Mantine-Hülle geriet im Positionsdialog in eine Endlosschleife.
import { useComputedColorScheme } from "@mantine/core";
import { useMemo } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "../format.ts";

// Auf Unterscheidbarkeit auch bei Farbfehlsichtigkeit geprüft, je Modus eigene Stufen.
const COLORS = {
  light: { Schätzung: "#257de0", Prognose: "#f47230" },
  dark: { Schätzung: "#338ced", Prognose: "#e76624" },
};

type Series = keyof typeof COLORS.light;

interface Props {
  data: ({ datum: string } & Partial<Record<Series, number>>)[];
  series: Series[];
  /** Stufen: Ein Wert gilt bis zur nächsten Änderung. */
  stepped?: boolean;
}

const compact = new Intl.NumberFormat("de-DE", {
  notation: "compact",
  maximumFractionDigits: 1,
  style: "currency",
  currency: "EUR",
});

const GRID = "var(--mantine-color-default-border)";
const TEXT = "var(--mantine-color-text)";

// Alle Objekte und Funktionen für Recharts stehen hier außerhalb der Komponente: Recharts übernimmt sie in
// einen eigenen Speicher und gerät in eine Endlosschleife, wenn sie bei jedem Zeichnen neu entstehen.
const AXIS = { fontSize: 12, fill: "var(--mantine-color-dimmed)" };
const MARGIN = { top: 8, right: 12 };
const DOMAIN = ["auto", "auto"];
const TOOLTIP = { background: "var(--mantine-color-body)", borderColor: GRID, fontSize: 13 };
// Text in Textfarbe, die Linienfarbe tragen nur die Marken.
const TOOLTIP_ITEM = { color: TEXT };
const axisLabel = (value: number) => compact.format(value);
const tooltipValue = (value: unknown) => formatMoney(Number(value));
const legendLabel = (name: string) => <span style={{ color: TEXT }}>{name}</span>;

export default function CostChart({ data, series, stepped }: Props) {
  const colors = COLORS[useComputedColorScheme("light")];
  // Auch die Daten bleiben dieselben, solange sich ihr Inhalt nicht ändert.
  const content = JSON.stringify(data);
  const stable = useMemo(() => JSON.parse(content) as Props["data"], [content]);
  return (
    <ResponsiveContainer height={220}>
      <LineChart data={stable} margin={MARGIN}>
        <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="4 4" />
        <XAxis dataKey="datum" tick={AXIS} stroke={GRID} minTickGap={16} />
        {/* Linien brauchen keine Nulllinie, sonst sähe man die Änderungen nicht. */}
        <YAxis width={72} domain={DOMAIN} tick={AXIS} stroke={GRID} tickFormatter={axisLabel} />
        <Tooltip formatter={tooltipValue} contentStyle={TOOLTIP} itemStyle={TOOLTIP_ITEM} />
        {series.length > 1 && <Legend verticalAlign="top" align="right" formatter={legendLabel} />}
        {series.map((name) => (
          <Line
            key={name}
            dataKey={name}
            type={stepped ? "stepAfter" : "linear"}
            stroke={colors[name]}
            strokeWidth={2}
            dot={data.length < 2}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
