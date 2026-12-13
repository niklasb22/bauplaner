// Gantt-Diagramm als SVG. Lange Zeiträume und viele Zeilen werden auf mehrere Bilder verteilt,
// weil ein einzelnes Bild nicht über Seiten umbrochen werden kann.
import type { ScheduleRow } from "@bauplaner/core";

const WIDTH = 680;
const LABEL = 210;
const ROW = 20;
const HEAD = 22;
const ROWS_PER_CHART = 40;
const DAYS_PER_CHART = 183;
const DAY_MS = 86_400_000;

const day = (iso: string) => Math.round(Date.parse(iso) / DAY_MS);
const month = new Intl.DateTimeFormat("de-DE", { month: "short", year: "2-digit", timeZone: "UTC" });

const chunks = <T,>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

interface ChartProps {
  rows: ScheduleRow[];
  from: number;
  days: number;
  today: number;
}

function Chart({ rows, from, days, today }: ChartProps) {
  const scale = (WIDTH - LABEL) / days;
  const x = (d: number) => LABEL + (d - from) * scale;
  const height = HEAD + rows.length * ROW;

  const months: number[] = [];
  const cursor = new Date(from * DAY_MS);
  cursor.setUTCDate(1);
  while (cursor.getTime() / DAY_MS < from + days) {
    months.push(cursor.getTime() / DAY_MS);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  const index = new Map(rows.map((row, i) => [row.id, i]));
  const center = (i: number) => HEAD + i * ROW + ROW / 2;
  const visible = (d: number) => d >= from && d <= from + days;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} width="100%" className="gantt">
      <title>Terminplan</title>
      {rows.map((row, i) => (
        <line key={row.id} x1={0} x2={WIDTH} y1={HEAD + i * ROW} y2={HEAD + i * ROW} stroke="#e5e5e5" />
      ))}
      {months.map((m) => (
        <g key={m}>
          {m >= from && <line x1={x(m)} x2={x(m)} y1={0} y2={height} stroke="#d0d0d0" />}
          {x(Math.max(m, from)) < WIDTH - 30 && (
            <text x={x(Math.max(m, from)) + 3} y={14} fontSize={10} fill="#555">
              {month.format(m * DAY_MS)}
            </text>
          )}
        </g>
      ))}
      {rows.flatMap((row, i) =>
        row.vorgaenger.map((dependency) => {
          const other = index.get(dependency.id);
          const predecessor = other === undefined ? undefined : rows[other];
          if (!predecessor?.ende || !row.start) return null;
          const start = day(predecessor.ende) + 1;
          const end = day(row.start);
          if (!visible(start) || !visible(end)) return null;
          return (
            <path
              key={`${dependency.id}-${row.id}`}
              d={`M ${x(start)} ${center(other!)} H ${x(start) + 4} V ${center(i)} H ${x(end)}`}
              fill="none"
              stroke="#888"
              strokeWidth={0.8}
            />
          );
        }),
      )}
      {rows.map((row, i) => {
        const y = HEAD + i * ROW;
        const max = 36 - row.tiefe * 2;
        const label = row.name.length > max ? `${row.name.slice(0, max - 1)}…` : row.name;
        // Balken auf den sichtbaren Zeitraum beschneiden.
        const start = row.start ? Math.max(day(row.start), from) : null;
        const end = row.ende ? Math.min(day(row.ende) + 1, from + days) : null;
        const done =
          row.start && row.ende
            ? day(row.start) + ((day(row.ende) + 1 - day(row.start)) * row.fortschritt) / 100
            : 0;
        return (
          <g key={row.id}>
            <text x={4 + row.tiefe * 10} y={y + 14} fontSize={10} fontWeight={row.hatKinder ? 700 : 400}>
              {label}
            </text>
            {start !== null && end !== null && end > start && (
              <>
                <rect
                  x={x(start)}
                  y={y + (row.hatKinder ? 7 : 4)}
                  width={(end - start) * scale}
                  height={row.hatKinder ? 6 : 12}
                  rx={2}
                  fill={row.hatKinder ? "#555" : row.ueberfaellig ? "#f3b4b4" : "#a9cdf5"}
                />
                {!row.hatKinder && done > start && (
                  <rect
                    x={x(start)}
                    y={y + 4}
                    width={(Math.min(done, end) - start) * scale}
                    height={12}
                    rx={2}
                    fill={row.ueberfaellig ? "#d64545" : "#257de0"}
                  />
                )}
              </>
            )}
          </g>
        );
      })}
      <line x1={LABEL} x2={LABEL} y1={0} y2={height} stroke="#888" />
      {today >= from && today < from + days && (
        <line
          className="heute"
          x1={x(today + 0.5)}
          x2={x(today + 0.5)}
          y1={0}
          y2={height}
          stroke="#d64545"
          strokeWidth={1.5}
        />
      )}
    </svg>
  );
}

export function Gantt({ rows, today: iso }: { rows: ScheduleRow[]; today: string }) {
  const today = day(iso);
  const dated = rows.filter((r) => r.start && r.ende);
  const first = Math.min(today, ...dated.map((r) => day(r.start!)));
  const last = Math.max(today, ...dated.map((r) => day(r.ende!)));
  const total = last - first + 1;
  const periods = Math.ceil(total / DAYS_PER_CHART);
  // Bei mehreren Blättern haben alle denselben Maßstab.
  const days = periods === 1 ? total : DAYS_PER_CHART;

  return (
    <>
      {Array.from({ length: periods }, (_, period) => {
        const from = first + period * DAYS_PER_CHART;
        const inPeriod = rows.filter(
          (r) => periods === 1 || (r.start && r.ende && day(r.start) < from + days && day(r.ende) >= from),
        );
        return chunks(inPeriod, ROWS_PER_CHART).map((part) => (
          <Chart key={`${from}-${part[0]!.id}`} rows={part} from={from} days={days} today={today} />
        ));
      })}
    </>
  );
}
