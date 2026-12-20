import type { FileDocument } from "@bauplaner/core";
import { Button, Card, Group, Modal, Stack, Text } from "@mantine/core";
import { useRef, useState } from "react";
import { formatDate } from "../format.ts";

const fileTypes = { doc: "Dokument", angebot: "Angebot", rechnung: "Rechnung" };

/** Was mit einer Datei geschieht, deren Inhalt schon als Dokument, Rechnung oder Angebot abgelegt ist. */
export type DuplicateChoice =
  { art: "vorhanden"; ziel: FileDocument } | { art: "neu" } | { art: "abbrechen" };

export type AskDuplicate = (
  file: File,
  existing: FileDocument[],
  /** Eine E-Mail gibt es nur einmal, sie lässt sich nicht erneut ablegen. */
  canCreate: boolean,
) => Promise<DuplicateChoice>;

interface Question {
  file: File;
  existing: FileDocument[];
  canCreate: boolean;
}

/**
 * Fragt nach, wenn eine hochgeladene Datei schon als Dokument vorhanden ist. `useLabel` beschriftet die
 * Wahl des vorhandenen Dokuments, etwa „Link einfügen“ im Text oder „Öffnen“ in der Dokumentliste.
 */
export function useDuplicateDialog(useLabel: string) {
  const [question, setQuestion] = useState<Question | null>(null);
  const resolve = useRef<(choice: DuplicateChoice) => void>(() => {});
  // Der Text soll beim Ausblenden nicht verschwinden.
  const shown = useRef<Question | null>(null);
  if (question) shown.current = question;

  const ask: AskDuplicate = (file, existing, canCreate) =>
    new Promise((done) => {
      resolve.current = done;
      setQuestion({ file, existing, canCreate });
    });
  const answer = (choice: DuplicateChoice) => {
    setQuestion(null);
    resolve.current(choice);
  };

  const q = shown.current;
  const dialog = (
    <Modal
      opened={question !== null}
      onClose={() => answer({ art: "abbrechen" })}
      title="Datei schon vorhanden"
    >
      {q && (
        <Stack>
          <Text size="sm" style={{ overflowWrap: "anywhere" }}>
            Der Inhalt von „{q.file.name}“ ist schon abgelegt
            {q.existing.length === 1 ? ":" : ` (${q.existing.length}-mal):`}
          </Text>
          {q.existing.map((d) => (
            <Card key={`${d.art}-${d.id}`} withBorder padding="xs">
              <Group justify="space-between" wrap="nowrap">
                <div style={{ minWidth: 0 }}>
                  <Text size="sm" fw={500} style={{ overflowWrap: "anywhere" }}>
                    {d.titel}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {[
                      d.plan ? "Plan" : fileTypes[d.art],
                      d.datum && `vom ${formatDate(d.datum)}`,
                      d.fruehereFassung && `als Fassung ${d.fruehereFassung}`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </Text>
                </div>
                <Button
                  size="compact-sm"
                  aria-label={`${useLabel}: ${d.titel}`}
                  onClick={() => answer({ art: "vorhanden", ziel: d })}
                >
                  {useLabel}
                </Button>
              </Group>
            </Card>
          ))}
          {!q.canCreate && (
            <Text size="sm" c="dimmed">
              Eine E-Mail wird nur einmal abgelegt.
            </Text>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => answer({ art: "abbrechen" })}>
              Nicht ablegen
            </Button>
            {q.canCreate && (
              <Button variant="default" onClick={() => answer({ art: "neu" })}>
                Trotzdem neu ablegen
              </Button>
            )}
          </Group>
        </Stack>
      )}
    </Modal>
  );
  return { ask, dialog };
}
