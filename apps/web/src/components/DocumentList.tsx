import type { DocumentInfo } from "@bauplaner/core";
import { Card, Group, Stack, Text, UnstyledButton } from "@mantine/core";
import { IconFile, IconFileTypePdf, IconMail, IconPhoto } from "@tabler/icons-react";
import { formatDate } from "../format.ts";

const icon = (file: DocumentInfo["datei"]) => {
  if (file.mimeType === "application/pdf") return IconFileTypePdf;
  if (file.mimeType.startsWith("image/")) return IconPhoto;
  if (file.mimeType === "message/rfc822" || /\.eml$/i.test(file.name)) return IconMail;
  return IconFile;
};

export function DocumentList({
  documents,
  onSelect,
}: {
  documents: DocumentInfo[];
  onSelect(id: string): void;
}) {
  return (
    <Stack gap="xs">
      {documents.map((d) => {
        const Icon = icon(d.datei);
        return (
          <Card key={d.id} withBorder padding="sm">
            <UnstyledButton onClick={() => onSelect(d.id)}>
              <Group wrap="nowrap" align="flex-start">
                <Icon size={24} aria-hidden style={{ flexShrink: 0 }} />
                <div style={{ minWidth: 0 }}>
                  <Text fw={500} style={{ overflowWrap: "anywhere" }}>
                    {d.titel}
                    {d.archiviert && " (archiviert)"}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {[
                      d.plan ? `Plan, Fassung ${d.fassungen.length}` : "",
                      formatDate(d.fassungen.at(-1)?.datum ?? d.datum),
                      d.mail?.von,
                      ...d.positionen.map((p) => p.pfad),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </div>
              </Group>
            </UnstyledButton>
          </Card>
        );
      })}
    </Stack>
  );
}
