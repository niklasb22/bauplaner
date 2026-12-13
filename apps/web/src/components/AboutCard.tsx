import { Card, Group, Stack, Text, Title } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

interface BuildInfo {
  version: string;
  tag: string | null;
  commit: string | null;
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <Group justify="space-between">
    <Text size="sm" c="dimmed">
      {label}
    </Text>
    <Text size="sm" ff="monospace">
      {value}
    </Text>
  </Group>
);

export function AboutCard() {
  const info = useQuery({
    queryKey: ["version"],
    queryFn: async () => {
      const response = await fetch("/api/version");
      if (!response.ok) throw new Error("Version nicht abrufbar");
      return (await response.json()) as BuildInfo;
    },
  });
  if (!info.data) return null;
  return (
    <Card withBorder component="section" aria-label="Version">
      <Stack gap="xs">
        <Title order={3}>Version</Title>
        <Row label="Version" value={info.data.version} />
        {info.data.tag && <Row label="Letzter Tag" value={info.data.tag} />}
        <Row label="Commit" value={info.data.commit ?? "unbekannt"} />
      </Stack>
    </Card>
  );
}
