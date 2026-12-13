import { Alert, Button, Group } from "@mantine/core";

interface Props {
  dirty: boolean;
  pending: boolean;
  error: Error | null;
  onDiscard(): void;
}

/** Speichern-Knopf eines Formulars samt Fehler- und Konfliktanzeige. */
export function SaveBar({ dirty, pending, error, onDiscard }: Props) {
  return (
    <>
      {error && (
        <Alert color="red" title="Nicht gespeichert">
          {error.message}
          <Button display="block" mt="xs" size="xs" variant="light" onClick={onDiscard}>
            Eingaben verwerfen und neu laden
          </Button>
        </Alert>
      )}
      <Group justify="flex-end">
        <Button type="submit" disabled={!dirty} loading={pending}>
          Speichern
        </Button>
      </Group>
    </>
  );
}
