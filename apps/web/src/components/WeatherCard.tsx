import type { DiaryDay } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { fetchWeather, useCommand, useProject, useStand } from "../api.ts";
import { WeatherIcon } from "./WeatherIcon.tsx";

const number = (value: number | null, unit: string) =>
  value === null ? null : `${value.toLocaleString("de-DE")} ${unit}`;

export function WeatherCard({ day }: { day: DiaryDay }) {
  const readOnly = useStand() !== undefined;
  const location = useProject().data?.ort;
  const [editing, setEditing] = useState(false);
  const refetch = useMutation({ mutationFn: fetchWeather });
  const weather = day.wetter;

  const details = weather && [
    weather.tMin !== null || weather.tMax !== null
      ? `${weather.tMin?.toLocaleString("de-DE") ?? "?"} bis ${weather.tMax?.toLocaleString("de-DE") ?? "?"} °C`
      : null,
    number(weather.precipitationMm, "mm Niederschlag"),
    number(weather.windMaxKmh, "km/h Wind"),
  ];

  return (
    <Card withBorder p="sm" aria-label="Wetter" component="section">
      <Stack gap={4}>
        <Group gap="xs">
          {weather && <WeatherIcon condition={weather.condition} size={28} />}
          <Text fw={500}>{weather ? weather.condition : "Noch kein Wetter"}</Text>
          {weather?.provisional && (
            <Badge size="sm" variant="light" color="yellow">
              vorläufig
            </Badge>
          )}
          {weather?.manual && (
            <Badge size="sm" variant="light" color="gray">
              von Hand
            </Badge>
          )}
        </Group>
        {details && <Text size="sm">{details.filter(Boolean).join(" · ")}</Text>}
        {!weather && location === null && (
          <Text size="sm" c="dimmed">
            Für das automatische Wetter den Baustellenort in den{" "}
            <Anchor component={Link} to="/einstellungen" size="sm">
              Einstellungen
            </Anchor>{" "}
            angeben.
          </Text>
        )}
        {!readOnly && (
          <Group gap="xs">
            <Button size="compact-sm" variant="subtle" onClick={() => setEditing(true)}>
              {weather ? "Wetter korrigieren" : "Wetter eintragen"}
            </Button>
            {location && (
              <Button
                size="compact-sm"
                variant="subtle"
                loading={refetch.isPending}
                onClick={() => refetch.mutate(day.datum)}
              >
                Neu abrufen
              </Button>
            )}
          </Group>
        )}
        {refetch.error && <Alert color="red">{refetch.error.message}</Alert>}
      </Stack>
      <Modal opened={editing} onClose={() => setEditing(false)} title="Wetter von Hand">
        {editing && <WeatherForm day={day} onDone={() => setEditing(false)} />}
      </Modal>
    </Card>
  );
}

function WeatherForm({ day, onDone }: { day: DiaryDay; onDone(): void }) {
  const old = day.wetter;
  const [condition, setCondition] = useState(old?.condition ?? "");
  const [values, setValues] = useState<Record<string, number | string>>({
    tMin: old?.tMin ?? "",
    tMax: old?.tMax ?? "",
    niederschlagMm: old?.precipitationMm ?? "",
    windMaxKmh: old?.windMaxKmh ?? "",
  });
  const save = useCommand(onDone);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const numbers = Object.fromEntries(
      Object.entries(values).map(([key, value]) => [key, value === "" ? null : Number(value)]),
    );
    save.mutate({
      name: "wetter_korrigieren",
      input: {
        datum: day.datum,
        wetterlage: condition.trim() || undefined,
        ...numbers,
        erwarteteVersion: old?.version ?? 0,
      },
    });
  };

  const input = (key: string, label: string) => (
    <NumberInput
      label={label}
      decimalSeparator=","
      hideControls
      value={values[key]}
      onChange={(value) => setValues((v) => ({ ...v, [key]: value }))}
    />
  );

  return (
    <Stack component="form" onSubmit={submit}>
      <TextInput label="Wetterlage" value={condition} onChange={(e) => setCondition(e.target.value)} />
      <SimpleGrid cols={2}>
        {input("tMin", "Tiefsttemperatur (°C)")}
        {input("tMax", "Höchsttemperatur (°C)")}
        {input("niederschlagMm", "Niederschlag (mm)")}
        {input("windMaxKmh", "Wind max. (km/h)")}
      </SimpleGrid>
      {save.error && <Alert color="red">{save.error.message}</Alert>}
      <Group justify="flex-end">
        <Button type="submit" loading={save.isPending}>
          Übernehmen
        </Button>
      </Group>
    </Stack>
  );
}
