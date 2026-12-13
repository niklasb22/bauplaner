import type { DocumentInfo } from "@bauplaner/core";
import {
  Alert,
  Button,
  FileButton,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { IconUpload } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { addDocument, useData, useStand } from "../api.ts";
import { DocumentDrawer } from "../components/DocumentDrawer.tsx";
import { DocumentList } from "../components/DocumentList.tsx";
import { DropZone } from "../components/DropZone.tsx";

export function DocumentsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("alle");
  const documents = useData<DocumentInfo[]>("dokumente_lesen", { mitArchivierten: showArchived });
  const readOnly = useStand() !== undefined;
  const selected = useSearch({ strict: false }).dokument ?? null;
  const navigate = useNavigate();
  const select = (id: string | null) =>
    void navigate({ to: "/dokumente", search: { dokument: id ?? undefined } });

  const resetRef = useRef<() => void>(null);
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const ids: string[] = [];
      // Wer im Reiter „Pläne“ hochlädt, legt Pläne an.
      for (const file of files) ids.push((await addDocument(file, undefined, kind === "plaene")).id);
      return ids;
    },
    // Bei einer einzelnen Datei gleich Titel und Zuordnung anbieten.
    onSuccess: (ids) => ids.length === 1 && select(ids[0]!),
    onSettled: () => resetRef.current?.(),
  });

  const text = search.toLocaleLowerCase("de");
  const visible = (documents.data ?? []).filter(
    (d) =>
      (kind === "alle" || (kind === "plaene" ? d.plan : d.mail !== null)) &&
      [d.titel, d.beschreibung, d.datei.name, ...d.positionen.map((p) => p.pfad)]
        .join(" ")
        .toLocaleLowerCase("de")
        .includes(text),
  );

  return (
    <>
      <DropZone mih="70dvh" disabled={readOnly} onFiles={(files) => upload.mutate(files)}>
        <Stack>
          <Group justify="space-between">
            <Title order={2}>Dokumente</Title>
            {!readOnly && (
              <FileButton
                multiple
                resetRef={resetRef}
                onChange={(files) => files.length && upload.mutate(files)}
              >
                {(props) => (
                  <Button {...props} leftSection={<IconUpload size={16} />} loading={upload.isPending}>
                    Hochladen
                  </Button>
                )}
              </FileButton>
            )}
          </Group>
          {upload.error && <Alert color="red">{upload.error.message}</Alert>}
          <SegmentedControl
            value={kind}
            onChange={setKind}
            data={[
              { value: "alle", label: "Alle" },
              { value: "plaene", label: "Pläne" },
              { value: "mails", label: "E-Mails" },
            ]}
          />
          <TextInput
            placeholder="Suchen"
            aria-label="Suchen"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Switch
            label="Archivierte anzeigen"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          {documents.error && <Alert color="red">{documents.error.message}</Alert>}
          {!documents.data && !documents.error && <Loader />}
          {documents.data && visible.length === 0 && <Text c="dimmed">Keine Dokumente.</Text>}
          <DocumentList documents={visible} onSelect={select} />
        </Stack>
      </DropZone>
      <DocumentDrawer id={selected} onClose={() => select(null)} />
    </>
  );
}
