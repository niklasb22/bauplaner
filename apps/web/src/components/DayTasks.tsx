import type { DayTask } from "@bauplaner/core";
import { Title } from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import { useStand } from "../api.ts";
import { formatDate } from "../format.ts";
import { TaskCard } from "./TaskCard.tsx";

/** Die Aufgaben eines Tages: fällige und erledigte erscheinen von selbst im Tagebuch. */
export function DayTasks({ tasks, date, today }: { tasks: DayTask[]; date: string; today: string }) {
  const readOnly = useStand() !== undefined;
  const navigate = useNavigate();
  if (tasks.length === 0) return null;
  return (
    <>
      <Title order={4}>Aufgaben</Title>
      {tasks.map((task) => {
        const overdue = task.status === "offen" && task.termin! < today;
        return (
          <TaskCard
            key={task.id}
            task={task}
            done={task.status === "erledigt"}
            detail={
              task.status === "erledigt"
                ? "erledigt"
                : overdue
                  ? `überfällig seit ${formatDate(task.termin!)}`
                  : task.status === "offen"
                    ? "heute fällig"
                    : "geplant"
            }
            color={overdue ? "red" : undefined}
            disabled={readOnly}
            onOpen={() =>
              void navigate({ to: "/tagebuch/$datum", params: { datum: date }, search: { aufgabe: task.id } })
            }
          />
        );
      })}
    </>
  );
}
