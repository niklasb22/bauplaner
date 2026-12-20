import { Card, Group, Text, UnstyledButton } from "@mantine/core";
import { TaskCheckbox } from "./TaskCheckbox.tsx";

export function TaskCard({
  task,
  done,
  detail,
  color,
  disabled,
  onOpen,
}: {
  task: { id: string; titel: string; version: number };
  done: boolean;
  detail: string;
  /** Farbe der Zeile darunter, etwa für Überfälliges. */
  color?: string;
  disabled: boolean;
  onOpen(): void;
}) {
  return (
    <Card withBorder padding="sm" style={{ flexShrink: 0 }}>
      <Group wrap="nowrap">
        <TaskCheckbox task={task} done={done} disabled={disabled} />
        <UnstyledButton flex={1} miw={0} onClick={onOpen}>
          <Text fw={500} td={done ? "line-through" : undefined} style={{ overflowWrap: "anywhere" }}>
            {task.titel}
          </Text>
          {detail && (
            <Text size="sm" c={color ?? "dimmed"}>
              {detail}
            </Text>
          )}
        </UnstyledButton>
      </Group>
    </Card>
  );
}
