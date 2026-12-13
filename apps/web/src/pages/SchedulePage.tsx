import { type Schedule, type ScheduleRow, statusLabels } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Badge,
  Box,
  Card,
  Drawer,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { useData } from "../api.ts";
import type { Zoom } from "../components/GanttChart.tsx";
import { PositionEditor } from "../components/PositionEditor.tsx";

// Das Diagramm wird erst geladen, wenn es gebraucht wird. Am Handy reicht meist die Liste.
const GanttChart = lazy(() => import("../components/GanttChart.tsx"));

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("de-DE", {
    timeZone: "UTC",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

export const formatRange = (start: string, end: string) =>
  start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`;

export function SchedulePage() {
  const plan = useData<Schedule>("terminplan_lesen");
  const narrow = useMediaQuery("(max-width: 48em)", window.innerWidth < 768, {
    getInitialValueInEffect: false,
  });
  const [view, setView] = useState<"liste" | "gantt" | null>(null);
  const [zoom, setZoom] = useState<Zoom>("tage");
  const selected = useSearch({ strict: false }).position ?? null;
  const navigate = useNavigate();
  const select = (id: string | null) =>
    void navigate({ to: "/terminplan", search: { position: id ?? undefined } });
  const shown = view ?? (narrow ? "liste" : "gantt");
  const rows = plan.data?.zeilen ?? [];

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Terminplan</Title>
        <SegmentedControl
          value={shown}
          onChange={(value) => setView(value as "liste" | "gantt")}
          data={[
            { value: "liste", label: "Liste" },
            { value: "gantt", label: "Diagramm" },
          ]}
        />
      </Group>
      {plan.error && <Alert color="red">{plan.error.message}</Alert>}
      {!plan.data && !plan.error && <Loader />}
      {plan.data && !plan.data.projektstart && (
        <Alert>
          Für die Terminplanung in den{" "}
          <Anchor component={Link} to="/einstellungen">
            Einstellungen
          </Anchor>{" "}
          einen Projektstart angeben.
        </Alert>
      )}
      {plan.data?.projektstart && plan.data.ende && (
        <Text size="sm">
          Projektstart {formatDate(plan.data.projektstart)}, voraussichtliches Ende{" "}
          <b>{formatDate(plan.data.ende)}</b>
        </Text>
      )}
      {rows.some((r) => r.zyklus) && (
        <Alert color="red" title="Zirkuläre Abhängigkeit">
          Einige Positionen warten gegenseitig aufeinander. Ihre Termine sind nicht verlässlich. Bitte eine
          der Abhängigkeiten entfernen.
        </Alert>
      )}
      {plan.data && rows.length === 0 && <Text c="dimmed">Noch keine Positionen.</Text>}
      {shown === "gantt" && plan.data?.projektstart && rows.length > 0 && (
        <>
          <SegmentedControl
            style={{ alignSelf: "flex-start" }}
            value={zoom}
            onChange={(value) => setZoom(value as Zoom)}
            data={[
              { value: "tage", label: "Tage" },
              { value: "wochen", label: "Wochen" },
              { value: "monate", label: "Monate" },
            ]}
          />
          <Box h="min(70vh, 640px)" style={{ border: "1px solid var(--mantine-color-default-border)" }}>
            <Suspense fallback={<Loader />}>
              <GanttChart rows={rows} zoom={zoom} narrow={narrow} onSelect={select} />
            </Suspense>
          </Box>
        </>
      )}
      {shown === "liste" && rows.map((row) => <Row key={row.id} row={row} onSelect={select} />)}
      <Drawer
        opened={selected !== null}
        onClose={() => select(null)}
        position="right"
        title="Position"
        size="md"
      >
        {selected && <PositionEditor key={selected} id={selected} />}
      </Drawer>
    </Stack>
  );
}

function Row({ row, onSelect }: { row: ScheduleRow; onSelect(id: string): void }) {
  return (
    <UnstyledButton onClick={() => onSelect(row.id)} ml={row.tiefe * 16}>
      <Card withBorder p="xs">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={row.hatKinder ? 700 : 500}>{row.name}</Text>
          {row.ueberfaellig ? (
            <Badge color="red" variant="light">
              überfällig
            </Badge>
          ) : (
            <Badge variant="light">{row.hatKinder ? `${row.fortschritt} %` : statusLabels[row.status]}</Badge>
          )}
        </Group>
        {row.start && row.ende && (
          <Text size="sm">
            {formatRange(row.start, row.ende)}
            {row.dauerTage !== null && ` · ${row.dauerTage} Tage`}
          </Text>
        )}
        {!row.hatKinder && row.dauerTage === null && (
          <Text size="xs" c="orange">
            Ohne Dauer
          </Text>
        )}
        {row.vorgaenger.length > 0 && (
          <Text size="xs" c="dimmed">
            Nach{" "}
            {row.vorgaenger.map((v) => v.pfad + (v.wartetage ? ` (+${v.wartetage} Tage)` : "")).join(", ")}
          </Text>
        )}
      </Card>
    </UnstyledButton>
  );
}
