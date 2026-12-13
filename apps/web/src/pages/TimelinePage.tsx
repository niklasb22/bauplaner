import type { TimelineEntry } from "@bauplaner/core";
import { Alert, Button, Card, Group, Select, Stack, Title } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { flatten, query, usePositions } from "../api.ts";
import { History } from "../components/History.tsx";

const PAGE = 50;

export function TimelinePage() {
  const [bereich, setBereich] = useState<string | null>(null);
  const [quelle, setQuelle] = useState<string | null>(null);
  const [position, setPosition] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const navigate = useNavigate();
  const positions = usePositions(true);
  const filter = {
    limit,
    bereich: bereich ?? undefined,
    quelle: quelle ?? undefined,
    position: position ?? undefined,
  };
  // Die Zeitachse zeigt immer alles, damit man von hier zu jedem Stand springen kann.
  const entries = useQuery({
    queryKey: ["zeitachse_lesen", filter],
    queryFn: () => query<TimelineEntry[]>("zeitachse_lesen", filter),
    placeholderData: (previous) => previous,
  });

  return (
    <Stack>
      <Title order={2}>Zeitachse</Title>
      <Group grow>
        <Select
          label="Bereich"
          placeholder="Alle"
          clearable
          value={bereich}
          onChange={setBereich}
          data={[
            { value: "projekt", label: "Projekt" },
            { value: "positionen", label: "Positionen" },
            { value: "termine", label: "Termine" },
            { value: "kosten", label: "Kosten" },
            { value: "tagebuch", label: "Tagebuch" },
            { value: "kontakte", label: "Kontakte" },
            { value: "dateien", label: "Dateien" },
            { value: "wissen", label: "Wissen" },
            { value: "aufgaben", label: "Aufgaben" },
          ]}
        />
        <Select
          label="Quelle"
          placeholder="Alle"
          clearable
          value={quelle}
          onChange={setQuelle}
          data={[
            { value: "ui", label: "Oberfläche" },
            { value: "mcp", label: "MCP" },
            { value: "system", label: "automatisch" },
          ]}
        />
      </Group>
      <Select
        label="Position"
        placeholder="Alle"
        clearable
        searchable
        value={position}
        onChange={setPosition}
        data={flatten(positions.data ?? []).map((n) => ({ value: n.id, label: n.pfad }))}
      />
      {entries.error && <Alert color="red">{entries.error.message}</Alert>}
      <Card withBorder>
        <Stack gap="sm">
          <History
            entries={entries.data ?? []}
            action={(entry) => (
              <Button
                variant="subtle"
                size="compact-xs"
                onClick={() => void navigate({ to: "/positionen", search: { stand: entry.seq } })}
              >
                Stand ansehen
              </Button>
            )}
          />
          {entries.data?.length === limit && limit < 500 && (
            <Button variant="default" onClick={() => setLimit(Math.min(limit + PAGE, 500))}>
              Mehr laden
            </Button>
          )}
        </Stack>
      </Card>
    </Stack>
  );
}
