import type { TimelineEntry } from "@bauplaner/core";
import { Badge, Group, Text } from "@mantine/core";
import type { ReactNode } from "react";

const SOURCE_LABELS: Record<string, string> = { ui: "Oberfläche", mcp: "MCP", system: "automatisch" };

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("de-DE", {
    timeZone: "Europe/Berlin",
    dateStyle: "medium",
    timeStyle: "short",
  });

export function History({
  entries,
  action,
}: {
  entries: TimelineEntry[];
  action?: (entry: TimelineEntry) => ReactNode;
}) {
  if (entries.length === 0) return <Text c="dimmed">Keine Änderungen.</Text>;
  return entries.map((entry) => (
    <Group key={entry.seq} justify="space-between" wrap="nowrap" align="flex-start">
      <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        <Text size="sm">{entry.text}</Text>
        <Group gap="xs">
          <Text size="xs" c="dimmed">
            {formatTime(entry.zeitpunkt)}
          </Text>
          <Badge size="xs" variant="light">
            {SOURCE_LABELS[entry.quelle] ?? entry.quelle}
          </Badge>
        </Group>
      </div>
      {action && <div style={{ flexShrink: 0 }}>{action(entry)}</div>}
    </Group>
  ));
}
