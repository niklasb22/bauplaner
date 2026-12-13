import type { ProjectOverview, TimelineEntry } from "@bauplaner/core";
import {
  Alert,
  Badge,
  Button,
  Card,
  Container,
  FileButton,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { command, query, restore } from "./api.ts";

/** Lädt alle Ansichten neu, sobald sich irgendwo etwas ändert (auch über MCP). */
function useLiveUpdates() {
  const client = useQueryClient();
  useEffect(() => {
    const events = new EventSource("/api/events");
    events.onmessage = () => void client.invalidateQueries();
    events.onopen = () => void client.invalidateQueries();
    return () => events.close();
  }, [client]);
}

function Settings({ project }: { project: ProjectOverview }) {
  // Der Stand beim Laden bleibt erhalten, damit eine Änderung von anderswo als Konflikt auffällt.
  const [base, setBase] = useState(project);
  const [name, setName] = useState(project.name);
  const [start, setStart] = useState(project.projektstart ?? "");
  const dirty = name !== base.name || start !== (base.projektstart ?? "");

  const reset = (next: ProjectOverview) => {
    setBase(next);
    setName(next.name);
    setStart(next.projektstart ?? "");
  };
  // Ohne eigene Eingaben wird der neue Stand einfach übernommen.
  if (!dirty && project.version !== base.version) reset(project);

  const save = useMutation({
    mutationFn: () =>
      command("einstellungen_aendern", {
        name,
        projektstart: start || null,
        erwarteteVersion: base.version,
      }),
    onSuccess: async () => {
      reset(await query<ProjectOverview>("projekt_uebersicht"));
    },
  });

  const discard = () => {
    reset(project);
    save.reset();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <Card withBorder component="form" onSubmit={submit}>
      <Stack>
        <Title order={3}>Projekt</Title>
        <TextInput label="Projektname" value={name} required onChange={(e) => setName(e.target.value)} />
        <DateInput
          label="Projektstart"
          placeholder="TT.MM.JJJJ"
          valueFormat="DD.MM.YYYY"
          clearable
          value={start || null}
          onChange={(value) => setStart(value ?? "")}
        />
        {save.error && (
          <Alert color="red" title="Nicht gespeichert">
            {save.error.message}
            <Button mt="xs" size="xs" variant="light" onClick={discard}>
              Eingaben verwerfen und neu laden
            </Button>
          </Alert>
        )}
        <Group justify="flex-end">
          <Button type="submit" disabled={!dirty} loading={save.isPending}>
            Speichern
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}

function Backup() {
  const [file, setFile] = useState<File | null>(null);
  const [opened, setOpened] = useState(false);
  const resetRef = useRef<() => void>(null);
  const upload = useMutation({ mutationFn: restore, onSettled: () => setOpened(false) });
  return (
    <Card withBorder>
      <Stack>
        <Title order={3}>Datensicherung</Title>
        <Group>
          <Button component="a" href="/api/backup" download>
            Backup herunterladen
          </Button>
          <FileButton
            accept=".zip"
            resetRef={resetRef}
            onChange={(selected) => {
              setFile(selected);
              setOpened(selected !== null);
              // Dieselbe Datei soll erneut gewählt werden können.
              resetRef.current?.();
            }}
          >
            {(props) => (
              <Button {...props} variant="default" loading={upload.isPending}>
                Backup einspielen…
              </Button>
            )}
          </FileButton>
        </Group>
        {upload.error && <Alert color="red">{upload.error.message}</Alert>}
        {upload.data && <Alert color="green">Wiederhergestellt ({upload.data.ereignisse} Änderungen).</Alert>}
      </Stack>
      <Modal opened={opened} onClose={() => setOpened(false)} title="Backup einspielen?">
        <Stack>
          <Text>
            Der aktuelle Datenstand wird durch „{file?.name}“ ersetzt. Vorher wird er automatisch gesichert.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setOpened(false)}>
              Abbrechen
            </Button>
            <Button color="red" loading={upload.isPending} onClick={() => file && upload.mutate(file)}>
              Einspielen
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}

const SOURCE_LABELS: Record<string, string> = { ui: "Oberfläche", mcp: "MCP", system: "automatisch" };

function Timeline() {
  const { data } = useQuery({
    queryKey: ["zeitachse"],
    queryFn: () => query<TimelineEntry[]>("zeitachse_lesen"),
  });
  return (
    <Card withBorder>
      <Stack gap="xs">
        <Title order={3}>Letzte Änderungen</Title>
        {data?.length === 0 && <Text c="dimmed">Noch keine Änderungen.</Text>}
        {data?.map((entry) => (
          <div key={entry.seq}>
            <Text size="sm">{entry.text}</Text>
            <Group gap="xs">
              <Text size="xs" c="dimmed">
                {new Date(entry.zeitpunkt).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}
              </Text>
              <Badge size="xs" variant="light">
                {SOURCE_LABELS[entry.quelle] ?? entry.quelle}
              </Badge>
            </Group>
          </div>
        ))}
      </Stack>
    </Card>
  );
}

export function App() {
  useLiveUpdates();
  const project = useQuery({
    queryKey: ["projekt"],
    queryFn: () => query<ProjectOverview>("projekt_uebersicht"),
  });
  return (
    <Container size="sm" py="md">
      <Stack>
        <Title order={1}>Bauplaner</Title>
        {project.error && <Alert color="red">{project.error.message}</Alert>}
        {project.data && <Settings project={project.data} />}
        <Backup />
        <Timeline />
      </Stack>
    </Container>
  );
}
