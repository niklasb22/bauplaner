import type { PositionDetail } from "@bauplaner/core";
import { ActionIcon, Alert, Button, Group, NumberInput, Select, Stack, Text, Title } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
import { useState } from "react";
import { flatten, useCommand, usePositions } from "../api.ts";

/** Vorgänger und Nachfolger einer Position. Änderungen wirken sofort. */
export function Dependencies({ position, readOnly }: { position: PositionDetail; readOnly: boolean }) {
  const positions = usePositions();
  const run = useCommand(() => {
    setPredecessor(null);
    setWait("");
  });
  const [predecessor, setPredecessor] = useState<string | null>(null);
  const [wait, setWait] = useState<number | string>("");
  const used = new Set(position.vorgaenger.map((v) => v.id));
  const wait_ = (days: number) => (days ? ` · ${days} Tage Wartezeit` : "");

  return (
    <Stack gap="xs">
      <Title order={4}>Beginnt nach</Title>
      {position.vorgaenger.length === 0 && (
        <Text size="sm" c="dimmed">
          Keine Vorgänger.
        </Text>
      )}
      {position.vorgaenger.map((v) => (
        <Group key={v.id} justify="space-between" wrap="nowrap">
          <Text size="sm">
            {v.pfad}
            {wait_(v.wartetage)}
          </Text>
          {!readOnly && (
            <ActionIcon
              variant="subtle"
              color="red"
              aria-label={`Abhängigkeit zu ${v.pfad} entfernen`}
              onClick={() =>
                run.mutate({
                  name: "abhaengigkeit_entfernen",
                  input: { position: position.id, vorgaenger: v.id },
                })
              }
            >
              <IconX size={16} />
            </ActionIcon>
          )}
        </Group>
      ))}
      {!readOnly && (
        <Group align="flex-end" wrap="nowrap" gap="xs">
          <Select
            flex={1}
            label="Vorgänger hinzufügen"
            searchable
            data={flatten(positions.data ?? [])
              .filter((p) => p.id !== position.id && !used.has(p.id))
              .map((p) => ({ value: p.id, label: p.pfad }))}
            value={predecessor}
            onChange={setPredecessor}
          />
          <NumberInput
            w={90}
            label="Wartetage"
            placeholder="0"
            min={0}
            allowDecimal={false}
            hideControls
            value={wait}
            onChange={setWait}
          />
          <Button
            variant="light"
            disabled={!predecessor}
            loading={run.isPending}
            onClick={() =>
              run.mutate({
                name: "abhaengigkeit_setzen",
                input: { position: position.id, vorgaenger: predecessor, wartetage: Number(wait) || 0 },
              })
            }
          >
            Hinzufügen
          </Button>
        </Group>
      )}
      {run.error && <Alert color="red">{run.error.message}</Alert>}
      {position.nachfolger.length > 0 && (
        <Text size="sm" c="dimmed">
          Danach: {position.nachfolger.map((n) => n.pfad + wait_(n.wartetage)).join(", ")}
        </Text>
      )}
    </Stack>
  );
}
