import type { NoteInfo } from "@bauplaner/core";
import {
  Alert,
  Button,
  Drawer,
  Group,
  Loader,
  MultiSelect,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { type FormEvent, useState } from "react";
import { useCommand, useContacts, useData, useStand } from "../api.ts";
import { changedFields, useDraft } from "../useDraft.ts";
import { Markdown } from "./Markdown.tsx";
import { MarkdownEditor } from "./MarkdownEditor.tsx";
import { SaveBar } from "./SaveBar.tsx";

const toDraft = (n: NoteInfo) => ({
  titel: n.titel,
  datum: n.datum,
  teilnehmer: n.teilnehmer.map((t) => t.id),
  text: n.text,
});

interface Props {
  /** ID der Notiz, "neu" oder null für geschlossen. */
  id: string | null;
  date: string;
  onSelect(id: string | null): void;
}

export function NoteDrawer({ id, date, onSelect }: Props) {
  const empty: NoteInfo = {
    id: "",
    datum: date,
    titel: "",
    teilnehmer: [],
    text: "",
    archiviert: false,
    version: 0,
  };
  return (
    <Drawer
      opened={id !== null}
      onClose={() => onSelect(null)}
      position="right"
      size="lg"
      title={id === "neu" ? "Neue Gesprächsnotiz" : "Gesprächsnotiz"}
      // Escape schließt sonst beim Wählen eines @-Verweises die ganze Notiz.
      closeOnEscape={false}
    >
      {id === "neu" && <Form key={date} note={empty} onCreated={onSelect} />}
      {id !== null && id !== "neu" && <Existing key={id} id={id} />}
    </Drawer>
  );
}

function Existing({ id }: { id: string }) {
  const note = useData<NoteInfo>("notiz_lesen", { notiz: id });
  if (note.error && !note.data) return <Alert color="red">{note.error.message}</Alert>;
  if (!note.data) return <Loader />;
  return <Form note={note.data} />;
}

function Form({ note, onCreated }: { note: NoteInfo; onCreated?(id: string): void }) {
  const historic = useStand() !== undefined;
  const readOnly = historic || note.archiviert;
  const isNew = note.id === "";
  const storageKey = readOnly ? undefined : `bauplaner.notiz.${isNew ? `neu.${note.datum}` : note.id}`;
  const form = useDraft(note, (n) => n.version, toDraft, storageKey);
  const [writing, setWriting] = useState(isNew || form.restored);
  const save = useCommand((result) => {
    form.accept(result.geaendert);
    setWriting(false);
  });
  const archive = useCommand();
  const contacts = useContacts(true);
  const { draft, set } = form;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isNew) {
      save.mutate(
        { name: "notiz_anlegen", input: draft },
        {
          onSuccess: (result) => {
            form.forget();
            if (result.id) onCreated?.(result.id);
          },
        },
      );
      return;
    }
    save.mutate({
      name: "notiz_aendern",
      input: {
        notiz: note.id,
        erwarteteVersion: form.version,
        ...changedFields(draft, toDraft(form.base)),
      },
    });
  };

  return (
    <Stack component="form" onSubmit={submit}>
      {note.archiviert && <Alert>Diese Notiz ist archiviert.</Alert>}
      {!readOnly && !isNew && (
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
      {writing && !readOnly ? (
        <>
          <TextInput
            label="Titel"
            required
            value={draft.titel}
            onChange={(e) => set("titel", e.target.value)}
          />
          <DateInput
            label="Datum"
            valueFormat="DD.MM.YYYY"
            value={draft.datum}
            onChange={(value) => value && set("datum", value)}
          />
          <MultiSelect
            label="Teilnehmer"
            searchable
            hidePickedOptions
            data={(contacts.data ?? [])
              .filter((c) => !c.archiviert || draft.teilnehmer.includes(c.id))
              .map((c) => ({ value: c.id, label: c.name }))}
            value={draft.teilnehmer}
            onChange={(value) => set("teilnehmer", value)}
          />
          <MarkdownEditor
            label="Notiztext"
            date={draft.datum}
            value={draft.text}
            onChange={(value) => set("text", value)}
          />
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
        <>
          <Text fw={600} size="lg">
            {note.titel}
          </Text>
          {note.teilnehmer.length > 0 && (
            <Text size="sm" c="dimmed">
              Mit {note.teilnehmer.map((t) => t.name).join(", ")}
            </Text>
          )}
          <Markdown text={note.text} />
        </>
      )}
      {!isNew && !historic && (
        <Group justify="flex-start">
          <Button
            variant="subtle"
            color={note.archiviert ? "blue" : "red"}
            onClick={() =>
              archive.mutate({
                name: note.archiviert ? "notiz_wiederherstellen" : "notiz_archivieren",
                input: { notiz: note.id, erwarteteVersion: note.version },
              })
            }
          >
            {note.archiviert ? "Wiederherstellen" : "Archivieren"}
          </Button>
        </Group>
      )}
      {archive.error && <Alert color="red">{archive.error.message}</Alert>}
    </Stack>
  );
}
