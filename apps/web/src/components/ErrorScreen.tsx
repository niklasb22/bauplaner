import { Alert, Button, Stack, Text } from "@mantine/core";
import type { ErrorComponentProps } from "@tanstack/react-router";

/** Ersetzt die englische Standardmeldung, falls eine Ansicht abstürzt. Die Daten sind davon nicht betroffen. */
export function ErrorScreen({ error }: ErrorComponentProps) {
  return (
    <Alert color="red" title="Diese Ansicht konnte nicht angezeigt werden" m="md">
      <Stack align="flex-start" gap="xs">
        <Text size="sm">Gespeicherte Daten sind davon nicht betroffen.</Text>
        <Text size="xs" c="dimmed">
          {error instanceof Error ? error.message : String(error)}
        </Text>
        <Button size="xs" onClick={() => window.location.assign("/")}>
          Neu laden
        </Button>
      </Stack>
    </Alert>
  );
}
