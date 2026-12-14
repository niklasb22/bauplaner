import { berlinDate, type DiaryDay, type FieldInfo, type FieldValue } from "@bauplaner/core";
import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Card,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { IconChevronLeft, IconChevronRight, IconPlus } from "@tabler/icons-react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import dayjs from "dayjs";
import { type FormEvent, useState } from "react";
import { useCommand, useData, useStand } from "../api.ts";
import { DayChats } from "../components/DayChats.tsx";
import { DayMails } from "../components/DayMails.tsx";
import { DayPlans } from "../components/DayPlans.tsx";
import { DayTasks } from "../components/DayTasks.tsx";
import { DocumentDrawer } from "../components/DocumentDrawer.tsx";
import { FieldInput } from "../components/FieldInput.tsx";
import { Markdown } from "../components/Markdown.tsx";
import { MarkdownEditor } from "../components/MarkdownEditor.tsx";
import { NoteDrawer } from "../components/NoteDrawer.tsx";
import { SaveBar } from "../components/SaveBar.tsx";
import { TaskDrawer } from "../components/TaskDrawer.tsx";
import { WeatherCard } from "../components/WeatherCard.tsx";
import { InPlace } from "../documentLink.ts";
import { longDate } from "../format.ts";
import { changedFields, useDraft } from "../useDraft.ts";

const toDraft = (day: DiaryDay) => ({
  text: day.eintrag?.text ?? "",
  felder: Object.fromEntries((day.eintrag?.felder ?? []).map((f) => [f.id, f.wert])) as Record<
    string,
    FieldValue
  >,
});

export function DayPage() {
  const { datum } = useParams({ strict: false }) as { datum: string };
  const note = useSearch({ strict: false }).notiz ?? null;
  const document = useSearch({ strict: false }).dokument ?? null;
  const task = useSearch({ strict: false }).aufgabe ?? null;
  const navigate = useNavigate();
  const stand = useStand();
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(datum) && dayjs(datum).format("YYYY-MM-DD") === datum;
  const day = useData<DiaryDay>("tagebuch_lesen", { datum }, valid);
  const fields = useData<FieldInfo[]>("felder_lesen", { mitAusgeblendeten: true });

  const go = (date: string) => void navigate({ to: "/tagebuch/$datum", params: { datum: date } });
  const selectNote = (id: string | null) =>
    void navigate({ to: "/tagebuch/$datum", params: { datum }, search: { notiz: id ?? undefined } });
  const shift = (days: number) => go(dayjs(datum).add(days, "day").format("YYYY-MM-DD"));

  if (!valid) return <Alert color="red">Ungültiges Datum.</Alert>;

  return (
    <InPlace value={{ datum }}>
      <Stack>
        <Anchor component={Link} to="/tagebuch" size="sm">
          ← Alle Tage
        </Anchor>
        <Group justify="space-between" wrap="nowrap">
          <ActionIcon variant="default" size="lg" aria-label="Vorheriger Tag" onClick={() => shift(-1)}>
            <IconChevronLeft size={18} />
          </ActionIcon>
          <Title order={3} ta="center">
            {longDate(datum)}
          </Title>
          <ActionIcon variant="default" size="lg" aria-label="Nächster Tag" onClick={() => shift(1)}>
            <IconChevronRight size={18} />
          </ActionIcon>
        </Group>
        {day.error && <Alert color="red">{day.error.message}</Alert>}
        {(!day.data || !fields.data) && !day.error && <Loader />}
        {day.data && fields.data && (
          <>
            {(datum <= berlinDate() || day.data.wetter) && <WeatherCard day={day.data} />}
            {/* Über dem Eintrag, damit Offenes sofort ins Auge fällt. */}
            <DayTasks tasks={day.data.aufgaben} date={datum} today={berlinDate()} />
            <Entry key={`${datum}-${stand ?? ""}`} day={day.data} fields={fields.data} />
            <DayPlans plans={day.data.plaene} />
            <DayMails mails={day.data.mails} />
            <DayChats chats={day.data.chats} datum={datum} />
            <Group justify="space-between">
              <Title order={4}>Gesprächsnotizen</Title>
              {stand === undefined && (
                <Button
                  variant="light"
                  leftSection={<IconPlus size={16} />}
                  onClick={() => selectNote("neu")}
                >
                  Neue Notiz
                </Button>
              )}
            </Group>
            {day.data.notizen.length === 0 && <Text c="dimmed">Keine Gesprächsnotizen.</Text>}
            {day.data.notizen.map((n) => (
              <Card
                key={n.id}
                withBorder
                component="button"
                type="button"
                ta="left"
                onClick={() => selectNote(n.id)}
              >
                <Text fw={500}>{n.titel}</Text>
                <Text size="sm" c="dimmed">
                  {n.teilnehmer.map((t) => t.name).join(", ")}
                </Text>
              </Card>
            ))}
          </>
        )}
        <NoteDrawer id={note} date={datum} onSelect={selectNote} />
        <DocumentDrawer id={document} onClose={() => go(datum)} />
        <TaskDrawer id={task} onClose={() => go(datum)} />
      </Stack>
    </InPlace>
  );
}

function Entry({ day, fields }: { day: DiaryDay; fields: FieldInfo[] }) {
  const historic = useStand() !== undefined;
  const archived = day.eintrag?.archiviert ?? false;
  const readOnly = historic || archived;
  const storageKey = readOnly ? undefined : `bauplaner.tag.${day.datum}`;
  const form = useDraft(day, (d) => d.eintrag?.version ?? 0, toDraft, storageKey);
  const [writing, setWriting] = useState(!day.eintrag || form.restored);
  const save = useCommand((result) => {
    form.accept(result.geaendert);
    setWriting(false);
  });
  const archive = useCommand();
  const { draft, set } = form;
  const editing = writing && !readOnly;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const before = toDraft(form.base);
    const felder: Record<string, FieldValue | null> = changedFields(draft.felder, before.felder) as Record<
      string,
      FieldValue
    >;
    for (const id of Object.keys(before.felder)) if (!(id in draft.felder)) felder[id] = null;
    save.mutate({
      name: "tagebuch_schreiben",
      input: {
        datum: day.datum,
        text: draft.text !== before.text ? draft.text : undefined,
        felder,
        erwarteteVersion: form.version,
      },
    });
  };

  const setField = (id: string, value: FieldValue | undefined) => {
    const { [id]: _removed, ...rest } = draft.felder;
    set("felder", value === undefined ? rest : { ...draft.felder, [id]: value });
  };

  return (
    <Stack component="form" onSubmit={submit}>
      {archived && <Alert>Dieser Eintrag ist archiviert.</Alert>}
      {!readOnly && day.eintrag && (
        <SegmentedControl
          value={writing ? "schreiben" : "lesen"}
          onChange={(value) => setWriting(value === "schreiben")}
          data={[
            { value: "lesen", label: "Lesen" },
            { value: "schreiben", label: "Schreiben" },
          ]}
        />
      )}
      {form.restored && <Alert color="blue">Ungespeicherte Eingaben wiederhergestellt.</Alert>}
      {editing ? (
        <>
          <MarkdownEditor
            label="Eintrag"
            date={day.datum}
            distribute
            value={draft.text}
            onChange={(value) => set("text", value)}
          />
          {fields
            .filter((field) => !field.ausgeblendet || field.id in draft.felder)
            .map((field) => (
              <FieldInput
                key={field.id}
                field={field}
                value={draft.felder[field.id]}
                onChange={(value) => setField(field.id, value)}
              />
            ))}
          <SaveBar
            dirty={form.dirty}
            pending={save.isPending}
            error={save.error}
            onDiscard={() => {
              form.reset();
              save.reset();
            }}
          />
        </>
      ) : (
        <Card withBorder>
          {!day.eintrag && <Text c="dimmed">Für diesen Tag gibt es keinen Eintrag.</Text>}
          {form.dirty && (
            <Text size="sm" c="orange" mb="xs">
              Es gibt ungespeicherte Änderungen.
            </Text>
          )}
          {day.eintrag && <Markdown text={day.eintrag.text} />}
          {day.eintrag?.felder.map((f) => (
            <Text key={f.id} size="sm">
              <b>{f.bezeichnung}:</b> {f.anzeige}
            </Text>
          ))}
        </Card>
      )}
      {!historic && day.eintrag && (
        <Group>
          <Button
            variant="subtle"
            color={archived ? "blue" : "red"}
            onClick={() =>
              archive.mutate({
                name: archived ? "tagebuch_wiederherstellen" : "tagebuch_archivieren",
                input: { datum: day.datum, erwarteteVersion: day.eintrag?.version },
              })
            }
          >
            {archived ? "Eintrag wiederherstellen" : "Eintrag archivieren"}
          </Button>
        </Group>
      )}
      {archive.error && <Alert color="red">{archive.error.message}</Alert>}
    </Stack>
  );
}
