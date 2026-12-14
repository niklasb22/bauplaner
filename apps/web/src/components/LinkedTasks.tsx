import { berlinDate, type TaskInfo } from "@bauplaner/core";
import { Alert, Button, Group, Stack, Text, TextInput, Title } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useCommand, useStand } from "../api.ts";
import { formatDate } from "../format.ts";
import { TaskCard } from "./TaskCard.tsx";

/** Termin, Position und Kontakt einer Aufgabe in einer Zeile. Was die Ansicht schon zeigt, entfällt. */
export function taskLine(
  task: TaskInfo,
  today: string,
  omit: { position?: boolean; kontakt?: boolean } = {},
) {
  const overdue = !task.erledigtAm && task.termin !== null && task.termin < today;
  const when = task.erledigtAm
    ? `erledigt am ${formatDate(task.erledigtAm)}`
    : task.termin
      ? `${overdue ? "überfällig seit" : "bis"} ${formatDate(task.termin)}`
      : "";
  const parts = [
    task.archiviert && "archiviert",
    when,
    !omit.position && task.position?.pfad,
    !omit.kontakt && task.kontakt?.name,
  ];
  return { detail: parts.filter(Boolean).join(" · "), overdue };
}

/** Aufgaben einer Position oder eines Kontakts, mit Feld für eine neue. */
export function LinkedTasks({
  tasks,
  owner,
}: {
  tasks: TaskInfo[];
  owner: { position: string } | { kontakt: string };
}) {
  const readOnly = useStand() !== undefined;
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const add = useCommand(() => setTitle(""));
  const today = berlinDate();
  const omit = "position" in owner ? { position: true } : { kontakt: true };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Liegt im Formular der Position, das darf nicht mit abgeschickt werden.
    event.stopPropagation();
    add.mutate({ name: "aufgabe_anlegen", input: { titel: title, ...owner } });
  };

  return (
    <Stack gap="xs">
      <Title order={4}>Aufgaben</Title>
      {tasks.length === 0 && <Text c="dimmed">Keine Aufgaben.</Text>}
      {tasks.map((task) => {
        const { detail, overdue } = taskLine(task, today, omit);
        return (
          <TaskCard
            key={task.id}
            task={task}
            done={task.erledigtAm !== null}
            detail={detail}
            color={overdue ? "red" : undefined}
            disabled={readOnly}
            onOpen={() => void navigate({ to: "/aufgaben", search: { aufgabe: task.id } })}
          />
        );
      })}
      {!readOnly && (
        <Group component="form" onSubmit={submit} align="flex-end" wrap="nowrap">
          <TextInput
            flex={1}
            aria-label="Neue Aufgabe"
            placeholder="Neue Aufgabe"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Button type="submit" variant="light" leftSection={<IconPlus size={16} />} loading={add.isPending}>
            Anlegen
          </Button>
        </Group>
      )}
      {add.error && <Alert color="red">{add.error.message}</Alert>}
    </Stack>
  );
}
