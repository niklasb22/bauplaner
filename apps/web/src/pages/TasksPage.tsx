import { berlinDate, type TaskInfo } from "@bauplaner/core";
import { Alert, Button, Group, Loader, Stack, Switch, Text, TextInput, Title } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconPlus } from "@tabler/icons-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useCommand, useData, useStand } from "../api.ts";
import { TaskCard } from "../components/TaskCard.tsx";
import { TaskDrawer } from "../components/TaskDrawer.tsx";
import { formatDate } from "../format.ts";

export function TasksPage() {
  const [showArchived, setShowArchived] = useState(false);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState<string | null>(null);
  const tasks = useData<TaskInfo[]>("aufgaben_lesen", { mitArchivierten: showArchived });
  const readOnly = useStand() !== undefined;
  const selected = useSearch({ strict: false }).aufgabe ?? null;
  const navigate = useNavigate();
  const select = (id: string | null) =>
    void navigate({ to: "/aufgaben", search: { aufgabe: id ?? undefined } });
  const add = useCommand(() => {
    setTitle("");
    setDue(null);
  });
  const today = berlinDate();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate({ name: "aufgabe_anlegen", input: { titel: title, ...(due && { termin: due }) } });
  };

  const card = (task: TaskInfo) => {
    const overdue = !task.erledigtAm && task.termin !== null && task.termin < today;
    const detail = task.erledigtAm
      ? `erledigt am ${formatDate(task.erledigtAm)}`
      : task.termin
        ? `${overdue ? "überfällig seit" : "bis"} ${formatDate(task.termin)}`
        : "";
    return (
      <TaskCard
        key={task.id}
        task={task}
        done={task.erledigtAm !== null}
        detail={task.archiviert ? `archiviert${detail && `, ${detail}`}` : detail}
        color={overdue ? "red" : undefined}
        disabled={readOnly || task.archiviert}
        onOpen={() => select(task.id)}
      />
    );
  };

  const open = tasks.data?.filter((t) => !t.erledigtAm) ?? [];
  const done = tasks.data?.filter((t) => t.erledigtAm) ?? [];

  return (
    <Stack>
      <Title order={2}>Aufgaben</Title>
      {!readOnly && (
        <Group component="form" onSubmit={submit} align="flex-end">
          <TextInput
            flex="1 1 220px"
            label="Neue Aufgabe"
            placeholder="z. B. Daten an die Bank schicken"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <DateInput
            w={160}
            label="Zieltermin"
            placeholder="ohne"
            valueFormat="DD.MM.YYYY"
            clearable
            value={due}
            onChange={setDue}
          />
          <Button type="submit" leftSection={<IconPlus size={16} />} loading={add.isPending}>
            Anlegen
          </Button>
        </Group>
      )}
      {add.error && <Alert color="red">{add.error.message}</Alert>}
      {tasks.error && !tasks.data && <Alert color="red">{tasks.error.message}</Alert>}
      {!tasks.data && !tasks.error && <Loader />}
      <Switch
        label="Archivierte anzeigen"
        checked={showArchived}
        onChange={(e) => setShowArchived(e.target.checked)}
      />
      {tasks.data && open.length === 0 && <Text c="dimmed">Keine offenen Aufgaben.</Text>}
      {open.map(card)}
      {done.length > 0 && <Title order={4}>Erledigt</Title>}
      {done.map(card)}
      <TaskDrawer id={selected} onClose={() => select(null)} />
    </Stack>
  );
}
