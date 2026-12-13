import type { TaskDetail } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Button,
  Card,
  Drawer,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useCommand, useData, useStand } from "../api.ts";
import { formatDate } from "../format.ts";
import { changedFields, useDraft } from "../useDraft.ts";
import { Markdown } from "./Markdown.tsx";
import { MarkdownEditor } from "./MarkdownEditor.tsx";
import { SaveBar } from "./SaveBar.tsx";
import { TaskCheckbox } from "./TaskCheckbox.tsx";
import { WikiLinks } from "./WikiLinks.tsx";

export function TaskDrawer({ id, onClose }: { id: string | null; onClose(): void }) {
  return (
    <Drawer opened={id !== null} onClose={onClose} position="right" size="lg" title="Aufgabe">
      {id && <Existing key={id} id={id} />}
    </Drawer>
  );
}

function Existing({ id }: { id: string }) {
  const task = useData<TaskDetail>("aufgabe_lesen", { aufgabe: id });
  if (task.error && !task.data) return <Alert color="red">{task.error.message}</Alert>;
  if (!task.data) return <Loader />;
  return <Form task={task.data} />;
}

const toDraft = (t: TaskDetail) => ({ titel: t.titel, termin: t.termin, beschreibung: t.beschreibung });

function Form({ task }: { task: TaskDetail }) {
  const historic = useStand() !== undefined;
  const readOnly = historic || task.archiviert;
  const form = useDraft(
    task,
    (t) => t.version,
    toDraft,
    readOnly ? undefined : `bauplaner.aufgabe.${task.id}`,
  );
  const save = useCommand((result) => form.accept(result.geaendert));
  const archive = useCommand();
  const { draft, set } = form;
  const [writing, setWriting] = useState(!task.beschreibung || form.restored);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      name: "aufgabe_aendern",
      input: {
        aufgabe: task.id,
        erwarteteVersion: form.version,
        ...changedFields(draft, toDraft(form.base)),
      },
    });
  };

  return (
    <Stack>
      {task.archiviert && <Alert>Diese Aufgabe ist archiviert.</Alert>}
      <TaskCheckbox task={task} done={task.erledigtAm !== null} label="Erledigt" disabled={readOnly} />
      {task.erledigtAm && (
        <Text size="sm">
          Erledigt am{" "}
          <Anchor
            size="sm"
            renderRoot={(props) => (
              <Link {...props} to="/tagebuch/$datum" params={{ datum: task.erledigtAm! }} />
            )}
          >
            {formatDate(task.erledigtAm)}
          </Anchor>
        </Text>
      )}
      <Stack component="form" onSubmit={submit}>
        <TextInput
          label="Titel"
          required
          disabled={readOnly}
          value={draft.titel}
          onChange={(e) => set("titel", e.target.value)}
        />
        <DateInput
          label="Zieltermin"
          valueFormat="DD.MM.YYYY"
          clearable
          disabled={readOnly}
          value={draft.termin}
          onChange={(value) => set("termin", value)}
        />
        {!readOnly && (
          <SegmentedControl
            value={writing ? "schreiben" : "lesen"}
            onChange={(value) => setWriting(value === "schreiben")}
            data={[
              { value: "lesen", label: "Lesen" },
              { value: "schreiben", label: "Schreiben" },
            ]}
          />
        )}
        {writing && !readOnly ? (
          <MarkdownEditor
            label="Beschreibung"
            value={draft.beschreibung}
            onChange={(value) => set("beschreibung", value)}
          />
        ) : (
          <Card withBorder>
            {draft.beschreibung ? (
              <Markdown text={draft.beschreibung} />
            ) : (
              <Text c="dimmed">Keine Beschreibung.</Text>
            )}
          </Card>
        )}
        {!readOnly && (
          <SaveBar
            dirty={form.dirty}
            pending={save.isPending}
            error={save.error}
            onDiscard={() => {
              form.reset();
              save.reset();
            }}
          />
        )}
      </Stack>
      {task.erwaehnungen.length > 0 && <Title order={4}>Erwähnt im Tagebuch</Title>}
      {task.erwaehnungen.map((hit) => (
        <Anchor
          key={`${hit.datum}-${hit.id ?? "tag"}`}
          size="sm"
          renderRoot={(props) => (
            <Link {...props} to="/tagebuch/$datum" params={{ datum: hit.datum }} search={{ notiz: hit.id }} />
          )}
        >
          {formatDate(hit.datum)} · {hit.titel}
        </Anchor>
      ))}
      <WikiLinks pages={task.wissen} />
      {!historic && (
        <Button
          variant="subtle"
          color={task.archiviert ? "blue" : "red"}
          onClick={() =>
            archive.mutate({
              name: task.archiviert ? "aufgabe_wiederherstellen" : "aufgabe_archivieren",
              input: { aufgabe: task.id, erwarteteVersion: task.version },
            })
          }
        >
          {task.archiviert ? "Wiederherstellen" : "Archivieren"}
        </Button>
      )}
      {archive.error && <Alert color="red">{archive.error.message}</Alert>}
    </Stack>
  );
}
