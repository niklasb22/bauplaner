// Beträge über die Zeit: eine Achse, Linien mit festen Farben je Größe (nicht je Reihenfolge).
import "@mantine/charts/styles.css";
import { LineChart } from "@mantine/charts";
import { useComputedColorScheme } from "@mantine/core";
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

export default function CostChart({ data, series, stepped }: Props) {
  const scheme = useComputedColorScheme("light");
  return (
    <LineChart
      h={220}
      data={data}
      dataKey="datum"
      curveType={stepped ? "stepAfter" : "linear"}
      strokeWidth={2}
      withDots={data.length < 2}
      withLegend={series.length > 1}
      gridAxis="x"
      valueFormatter={(value) => formatMoney(value)}
      // Linien brauchen keine Nulllinie, sonst sähe man die Änderungen nicht.
      yAxisProps={{
        width: 70,
        domain: ["auto", "auto"],
        tickFormatter: (value: number) => compact.format(value),
      }}
      series={series.map((name) => ({ name, color: COLORS[scheme][name] }))}
    />
  );
}
