// Nur zur Darstellung: Die Termine berechnet die App selbst (packages/core/src/schedule.ts).
import "@svar-ui/react-gantt/all.css";
import { berlinDate, fromDay, type ScheduleRow, toDay } from "@bauplaner/core";
import { useComputedColorScheme } from "@mantine/core";
import { Gantt, type IApi, Willow, WillowDark } from "@svar-ui/react-gantt";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./gantt.css";

export type Zoom = "tage" | "wochen" | "monate";

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("de-DE", options);
  return (date: Date) => formatter.format(date);
};
const month = format({ month: "long", year: "numeric" });
const week = (date: Date) => `ab ${format({ day: "numeric", month: "numeric" })(date)}`;

const SCALES = {
  tage: {
    cellWidth: 28,
    scales: [
      { unit: "month", step: 1, format: month },
      { unit: "day", step: 1, format: format({ day: "numeric" }) },
    ],
  },
  wochen: {
    cellWidth: 64,
    scales: [
      { unit: "month", step: 1, format: month },
      { unit: "week", step: 1, format: week },
    ],
  },
  monate: {
    cellWidth: 90,
    scales: [
      { unit: "year", step: 1, format: format({ year: "numeric" }) },
      { unit: "month", step: 1, format: format({ month: "short" }) },
    ],
  },
};

const short = (iso: string) => format({ day: "2-digit", month: "2-digit", timeZone: "UTC" })(new Date(iso));
/** Die Bibliothek rechnet in Ortszeit. */
const local = (iso: string, addDays = 0) => new Date(`${fromDay(toDay(iso) + addDays)}T00:00:00`);

/** Ausschnitt der Skala, die die Bibliothek berechnet hat. */
interface Scales {
  start: Date;
  end: Date;
  width: number;
  minUnit: string;
  lengthUnitWidth: number;
}

/** Abstand eines Tages vom linken Rand in Pixeln, gemessen zur Tagesmitte. */
function position(day: Date, scales: Scales, cellWidth: number): number {
  // In der Monatsansicht ist jeder Monat gleich breit, ein Tag also nicht.
  if (scales.minUnit === "month") {
    const months =
      (day.getFullYear() - scales.start.getFullYear()) * 12 + day.getMonth() - scales.start.getMonth();
    const length = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
    return (months + (day.getDate() - 0.5) / length) * cellWidth;
  }
  return (Math.round((day.getTime() - scales.start.getTime()) / 86_400_000) + 0.5) * scales.lengthUnitWidth;
}

const COLUMNS = [
  { id: "text", header: "Position", width: 200 },
  { id: "von", header: "Start", width: 72 },
  { id: "bis", header: "Ende", width: 72 },
];

interface Props {
  rows: ScheduleRow[];
  zoom: Zoom;
  narrow: boolean;
  onSelect(id: string): void;
}

export default function GanttChart({ rows, zoom, narrow, onSelect }: Props) {
  const Theme = useComputedColorScheme("light") === "dark" ? WillowDark : Willow;
  const select = useRef(onSelect);
  select.current = onSelect;
  const root = useRef<HTMLDivElement>(null);
  const [api, setApi] = useState<IApi | null>(null);
  const [scales, setScales] = useState<Scales | null>(null);
  const [area, setArea] = useState<Element | null>(null);
  const heute = berlinDate();

  const { tasks, links } = useMemo(() => {
    const planned = rows.filter((r) => r.start && r.ende);
    const known = new Set(planned.map((r) => r.id));
    return {
      tasks: planned.map((r) => {
        const milestone = !r.hatKinder && !r.dauerTage && !r.istEnde;
        return {
          id: r.id,
          text: r.name,
          von: short(r.start!),
          bis: short(r.ende!),
          start: local(r.start!),
          // Für die Bibliothek ist das Ende der erste Tag danach.
          end: local(r.ende!, milestone ? 0 : 1),
          progress: r.fortschritt,
          parent: r.uebergeordnetId ?? 0,
          type: r.hatKinder ? "summary" : milestone ? "milestone" : "task",
          open: true,
        };
      }),
      links: planned.flatMap((r) =>
        r.vorgaenger
          .filter((v) => known.has(v.id))
          .map((v) => ({ id: `${v.id}>${r.id}`, source: v.id, target: r.id, type: "e2s" as const })),
      ),
    };
  }, [rows]);

  // Der Zeitraum reicht immer bis heute, damit die Linie auch vor Baubeginn zu sehen ist.
  const range = useMemo(() => {
    const days = [heute, ...rows.flatMap((r) => (r.start && r.ende ? [r.start, r.ende] : []))].map(toDay);
    return {
      start: local(fromDay(Math.min(...days)), -7),
      end: local(fromDay(Math.max(...days)), 14),
    };
  }, [rows, heute]);

  useEffect(() => api?.getReactiveState()._scales?.subscribe((value) => setScales(value ?? null)), [api]);

  const left = scales ? position(local(heute), scales, SCALES[zoom].cellWidth) : null;

  // Beim Öffnen und beim Wechsel des Maßstabs zu heute blättern.
  const scrolled = useRef("");
  useEffect(() => {
    const element = root.current?.querySelector(".wx-area") ?? null;
    setArea(element);
    if (
      !api ||
      !element ||
      left === null ||
      scales?.minUnit !== { tage: "day", wochen: "week", monate: "month" }[zoom]
    )
      return;
    if (scrolled.current === zoom) return;
    scrolled.current = zoom;
    const visible = root.current?.querySelector(".wx-chart")?.clientWidth ?? 0;
    api.exec("scroll-chart", { left: Math.max(0, left - visible / 3) });
  }, [api, scales, left, zoom]);

  return (
    <div ref={root} className="gantt-rahmen">
      <Theme fonts={false}>
        <Gantt
          tasks={tasks}
          links={links}
          columns={COLUMNS}
          // Bei schmalen Fenstern ist nur Platz für eine der beiden Flächen. Die Namen stehen an den Balken.
          displayMode={narrow ? "chart" : "all"}
          scales={SCALES[zoom].scales}
          cellWidth={SCALES[zoom].cellWidth}
          cellHeight={34}
          start={range.start}
          end={range.end}
          readonly
          init={(api: IApi) => {
            setApi(api);
            api.on("select-task", ({ id }) => id && select.current(String(id)));
          }}
        />
      </Theme>
      {area &&
        left !== null &&
        createPortal(<div className="gantt-heute" style={{ left }} title="Heute" />, area)}
    </div>
  );
}
