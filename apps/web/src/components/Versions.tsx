import type { DocumentDetail } from "@bauplaner/core";
import { Alert, Button, Card, FileButton, Group, Stack, Text, TextInput, Title } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconDownload, IconUpload } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { command, uploadFile } from "../api.ts";
import { formatDate } from "../format.ts";
import { DropZone, pdfOrImage } from "./DropZone.tsx";
import { fileUrl } from "./Markdown.tsx";
import { PdfButton } from "./PdfFile.tsx";

/** Die Fassungen eines Plans, jüngste zuerst, und das Ablegen einer neuen. */
export function Versions({ document, readOnly }: { document: DocumentDetail; readOnly: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: async () => {
      const info = await uploadFile(file!);
      return command("dokument_neue_fassung", {
        dokument: document.id,
        datei: info.hash,
        aenderung: note,
        ...(date && { datum: date }),
      });
    },
    onSuccess: () => {
      setFile(null);
      setNote("");
      setDate(null);
    },
  });

  return (
    <DropZone accept={pdfOrImage} disabled={readOnly} onFiles={(files) => setFile(files[0]!)}>
      <Stack gap="xs">
        <Title order={4}>Fassungen</Title>
        {[...document.fassungen].reverse().map((version) => (
          <Card key={version.nummer} withBorder padding="xs">
            <Text size="sm" fw={version.nummer === document.fassungen.length ? 600 : 400}>
              Fassung {version.nummer} · {formatDate(version.datum)}
              {version.nummer === document.fassungen.length && " (aktuell)"}
            </Text>
            {version.aenderung && <Text size="sm">{version.aenderung}</Text>}
            <Group gap="xs">
              {version.datei.mimeType === "application/pdf" && <PdfButton file={version.datei} />}
              <Button
                component="a"
                href={fileUrl(version.datei.hash)}
                download={version.datei.name}
                size="compact-sm"
                variant="subtle"
                leftSection={<IconDownload size={16} />}
              >
                Herunterladen
              </Button>
            </Group>
          </Card>
        ))}
        {!readOnly && (
          <>
            <FileButton accept="application/pdf,image/*" onChange={setFile}>
              {(props) => (
                <Button {...props} variant="light" leftSection={<IconUpload size={16} />}>
                  Neue Fassung hochladen…
                </Button>
              )}
            </FileButton>
            {file && (
              <Stack
                component="form"
                gap="xs"
                onSubmit={(event) => {
                  event.preventDefault();
                  add.mutate();
                }}
              >
                <Text size="sm" style={{ overflowWrap: "anywhere" }}>
                  {file.name}
                </Text>
                <TextInput
                  label="Was hat sich geändert?"
                  required
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <DateInput
                  label="Datum der Änderung"
                  placeholder="heute"
                  valueFormat="DD.MM.YYYY"
                  clearable
                  value={date}
                  onChange={setDate}
                />
                <Group justify="flex-end">
                  <Button variant="default" onClick={() => setFile(null)}>
                    Abbrechen
                  </Button>
                  <Button type="submit" loading={add.isPending}>
                    Fassung ablegen
                  </Button>
                </Group>
              </Stack>
            )}
            {add.error && <Alert color="red">{add.error.message}</Alert>}
          </>
        )}
      </Stack>
    </DropZone>
  );
}
