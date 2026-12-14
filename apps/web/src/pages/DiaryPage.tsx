import { berlinDate, type DaySummary, type DiaryHit } from "@bauplaner/core";
import { Alert, Button, Card, Group, Image, Indicator, Stack, Text, TextInput, Title } from "@mantine/core";
import { DatePicker } from "@mantine/dates";
import { useDebouncedValue } from "@mantine/hooks";
import { IconCalendar, IconPlus, IconSearch } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useData, useStand } from "../api.ts";
import { fileUrl } from "../components/Markdown.tsx";
import { WeatherIcon } from "../components/WeatherIcon.tsx";
import { longDate } from "../format.ts";

const PAGE = 30;

export function DiaryPage() {
  const navigate = useNavigate();
  const readOnly = useStand() !== undefined;
  const [search, setSearch] = useState("");
  const [term] = useDebouncedValue(search.trim(), 250);
  const [calendar, setCalendar] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const days = useData<DaySummary[]>("tagebuch_liste", { limit: 2000 });
  const searching = term.length >= 2;
  const hits = useData<DiaryHit[]>("suchen", { text: term }, searching);
  const marked = new Set(days.data?.map((d) => d.datum));

  const open = (datum: string, notiz?: string) =>
    void navigate({ to: "/tagebuch/$datum", params: { datum }, search: { notiz } });

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Bautagebuch</Title>
        {!readOnly && (
          <Button leftSection={<IconPlus size={16} />} onClick={() => open(berlinDate())}>
            Heute eintragen
          </Button>
        )}
      </Group>
      <Group wrap="nowrap">
        <TextInput
          flex={1}
          placeholder="Tagebuch durchsuchen"
          aria-label="Tagebuch durchsuchen"
          leftSection={<IconSearch size={16} />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button
          variant="default"
          leftSection={<IconCalendar size={16} />}
          onClick={() => setCalendar(!calendar)}
        >
          Kalender
        </Button>
      </Group>
      {calendar && (
        <Card withBorder style={{ alignSelf: "center" }}>
          <DatePicker
            value={null}
            onChange={(date) => date && open(date)}
            renderDay={(date) => (
              <Indicator size={6} offset={-4} position="bottom-center" disabled={!marked.has(date)}>
                <div>{Number(date.slice(8, 10))}</div>
              </Indicator>
            )}
          />
        </Card>
      )}
      {days.error && <Alert color="red">{days.error.message}</Alert>}
      {searching ? (
        <>
          {hits.data?.length === 0 && <Text c="dimmed">Nichts gefunden.</Text>}
          {hits.data?.map((hit) => (
            <Card
              key={`${hit.datum}-${hit.id ?? "tag"}`}
              withBorder
              component="button"
              type="button"
              ta="left"
              onClick={() => open(hit.datum, hit.id)}
            >
              <Text fw={500}>{longDate(hit.datum)}</Text>
              <Text size="sm" c="dimmed">
                {hit.titel}
              </Text>
              <Text size="sm">{hit.auszug}</Text>
            </Card>
          ))}
        </>
      ) : (
        <>
          {days.data?.length === 0 && <Text c="dimmed">Noch keine Einträge.</Text>}
          {days.data?.slice(0, limit).map((day) => (
            <Card
              key={day.datum}
              withBorder
              component="button"
              type="button"
              ta="left"
              onClick={() => open(day.datum)}
            >
              <Group justify="space-between">
                <Text fw={500}>{longDate(day.datum)}</Text>
                {day.wetter && (
                  <Group gap={4} wrap="nowrap">
                    <WeatherIcon condition={day.wetter.condition} />
                    <Text size="sm" c="dimmed">
                      {day.wetter.condition}
                      {day.wetter.tMax !== null && `, ${day.wetter.tMax.toLocaleString("de-DE")} °C`}
                    </Text>
                  </Group>
                )}
              </Group>
              {day.auszug && <Text size="sm">{day.auszug}</Text>}
              {day.notizen.length > 0 && (
                <Text size="sm" c="dimmed">
                  Notizen: {day.notizen.join(", ")}
                </Text>
              )}
              {day.aufgaben.length > 0 && (
                <Text size="sm" c="dimmed">
                  Aufgaben:{" "}
                  {day.aufgaben.map((t) => `${t.status === "erledigt" ? "✓ " : ""}${t.titel}`).join(", ")}
                </Text>
              )}
              {day.plaene.length > 0 && (
                <Text size="sm" c="dimmed">
                  Pläne: {day.plaene.join(", ")}
                </Text>
              )}
              {day.mails.length > 0 && (
                <Text size="sm" c="dimmed">
                  E-Mails: {day.mails.join(", ")}
                </Text>
              )}
              {day.chats.length > 0 && (
                <Text size="sm" c="dimmed">
                  {day.chats.join(", ")}
                </Text>
              )}
              {day.bilder.length > 0 && (
                <Group gap={6} mt={6}>
                  {day.bilder.slice(0, 4).map((hash) => (
                    <Image key={hash} src={fileUrl(hash, 400)} alt="" w={72} h={72} radius="sm" />
                  ))}
                </Group>
              )}
            </Card>
          ))}
          {(days.data?.length ?? 0) > limit && (
            <Button variant="default" onClick={() => setLimit(limit + PAGE)}>
              Mehr laden
            </Button>
          )}
        </>
      )}
    </Stack>
  );
}
