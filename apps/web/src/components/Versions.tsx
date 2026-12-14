import {
  ActionIcon,
  Alert,
  Button,
  Card,
  FileButton,
  Group,
  NumberInput,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconArrowDown, IconArrowUp, IconDownload, IconUpload } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { command, uploadFile, useCommand } from "../api.ts";
import { formatDate, formatMoney, moneyInput } from "../format.ts";
import { DropZone, onlyPdf, pdfOrImage } from "./DropZone.tsx";
import { fileUrl } from "./Markdown.tsx";
import { PdfButton } from "./PdfFile.tsx";

export interface VersionItem {
  nummer: number;
  datum: string;
  aenderung: string;
  datei: { hash: string; name: string; mimeType?: string };
  /** Nur bei Angeboten. */
  betrag?: number;
}

/** Wessen Fassungen: ein Plan, ein Chat oder ein Angebot, jeweils mit ID und gelesener Version. */
export type VersionOwner = { art: "plan" | "chat" | "angebot"; id: string; version: number };

const documentCommands = {
  add: "dokument_neue_fassung",
  move: "dokument_fassung_verschieben",
  key: "dokument",
};
const commands = {
  plan: { ...documentCommands, accept: pdfOrImage, files: "application/pdf,image/*" },
  // Ein neuerer WhatsApp-Export ersetzt den Chat ganz.
  chat: { ...documentCommands, accept: undefined, files: ".md,.markdown,.txt,text/markdown,text/plain" },
  angebot: {
    add: "angebot_neue_fassung",
    move: "angebot_fassung_verschieben",
    key: "angebot",
    accept: onlyPdf,
    files: "application/pdf",
  },
} as const;

/**
 * Die Fassungen eines Plans oder Angebots, aktuelle zuerst. Die Reihenfolge lässt sich ändern, und ein
 * nachgereichter alter Stand wird nach seinem Datum einsortiert.
 */
export function Versions({
  owner,
  versions,
  readOnly,
}: {
  owner: VersionOwner;
  versions: VersionItem[];
  readOnly: boolean;
}) {
  const offer = owner.art === "angebot";
  const names = commands[owner.art];
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [amount, setAmount] = useState<number | string>("");
  const add = useMutation({
    mutationFn: async () => {
      const info = await uploadFile(file!);
      return command(names.add, {
        [names.key]: owner.id,
        datei: info.hash,
        ...(note && { aenderung: note }),
        ...(date && { datum: date }),
        ...(offer && { betrag: Number(amount) }),
      });
    },
    onSuccess: () => {
      setFile(null);
      setNote("");
      setDate(null);
      setAmount("");
    },
  });
  const move = useCommand();
  const shift = (from: number, to: number) =>
    move.mutate({
      name: names.move,
      input: { [names.key]: owner.id, fassung: from, nach: to, erwarteteVersion: owner.version },
    });
  const count = versions.length;

  return (
    <DropZone accept={names.accept} disabled={readOnly} onFiles={(files) => setFile(files[0]!)}>
      <Stack gap="xs">
        <Title order={4}>Fassungen</Title>
        {[...versions].reverse().map((version) => (
          <Card key={`${version.nummer}-${version.datei.hash}`} withBorder padding="xs">
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <Text size="sm" fw={version.nummer === count ? 600 : 400}>
                Fassung {version.nummer} · {formatDate(version.datum)}
                {version.betrag !== undefined && ` · ${formatMoney(version.betrag)}`}
                {version.nummer === count && " (aktuell)"}
              </Text>
              {!readOnly && count > 1 && (
                <Group gap={2} wrap="nowrap">
                  <ActionIcon
                    variant="subtle"
                    size="sm"
                    aria-label={`Fassung ${version.nummer} nach oben`}
                    disabled={version.nummer === count || move.isPending}
                    onClick={() => shift(version.nummer, version.nummer + 1)}
                  >
                    <IconArrowUp size={16} />
                  </ActionIcon>
                  <ActionIcon
                    variant="subtle"
                    size="sm"
                    aria-label={`Fassung ${version.nummer} nach unten`}
                    disabled={version.nummer === 1 || move.isPending}
                    onClick={() => shift(version.nummer, version.nummer - 1)}
                  >
                    <IconArrowDown size={16} />
                  </ActionIcon>
                </Group>
              )}
            </Group>
            {version.aenderung && <Text size="sm">{version.aenderung}</Text>}
            <Group gap="xs">
              {(version.datei.mimeType ?? "application/pdf") === "application/pdf" && (
                <PdfButton file={version.datei} />
              )}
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
        {move.error && <Alert color="red">{move.error.message}</Alert>}
        {!readOnly && (
          <>
            <FileButton accept={names.files} onChange={setFile}>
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
                {offer && (
                  <NumberInput
                    label="Betrag (brutto)"
                    required
                    {...moneyInput}
                    value={amount}
                    onChange={setAmount}
                  />
                )}
                <TextInput
                  label="Was hat sich geändert?"
                  required={owner.art === "plan"}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <DateInput
                  label={offer ? "Datum dieser Fassung" : "Datum der Änderung"}
                  placeholder={owner.art === "chat" ? "Tag der letzten Nachricht" : "heute"}
                  valueFormat="DD.MM.YYYY"
                  clearable
                  value={date}
                  onChange={setDate}
                />
                <Text size="xs" c="dimmed">
                  Ein älterer Stand wird nach seinem Datum einsortiert. Die Reihenfolge lässt sich danach mit
                  den Pfeilen ändern.
                </Text>
                <Group justify="flex-end">
                  <Button variant="default" onClick={() => setFile(null)}>
                    Abbrechen
                  </Button>
                  <Button type="submit" loading={add.isPending} disabled={offer && amount === ""}>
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
