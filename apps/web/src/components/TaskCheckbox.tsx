import { Alert, Checkbox } from "@mantine/core";
import { useCommand } from "../api.ts";

/** Abhaken und wieder öffnen. */
export function TaskCheckbox({
  task,
  done,
  label,
  disabled,
}: {
  task: { id: string; titel: string; version: number };
  done: boolean;
  label?: string;
  disabled: boolean;
}) {
  const command = useCommand();
  return (
    <>
      <Checkbox
        checked={done}
        disabled={disabled || command.isPending}
        label={label}
        aria-label={label ? undefined : `${task.titel} erledigt`}
        onChange={() =>
          command.mutate({
            name: done ? "aufgabe_oeffnen" : "aufgabe_erledigen",
            input: { aufgabe: task.id, erwarteteVersion: task.version },
          })
        }
      />
      {command.error && <Alert color="red">{command.error.message}</Alert>}
    </>
  );
}
