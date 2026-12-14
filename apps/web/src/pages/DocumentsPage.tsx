import type { DocumentInfo, OfferInfo } from "@bauplaner/core";
import {
  Alert,
  Button,
  FileButton,
  Group,
  Loader,
  Modal,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { IconPlus, IconUpload } from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { addDocuments, uploadFile, useData, useStand } from "../api.ts";
import { OfferForm } from "../components/CostSection.tsx";
import { DocumentDrawer } from "../components/DocumentDrawer.tsx";
import { DocumentList, type ListEntry } from "../components/DocumentList.tsx";
import { DropZone } from "../components/DropZone.tsx";
import { useDuplicateDialog } from "../components/DuplicateDialog.tsx";
import { OfferDrawer } from "../components/OfferDrawer.tsx";
import type { FileRef } from "../components/PdfFile.tsx";

const searchText = (entry: ListEntry) => {
  if (entry.art === "angebot") {
    const o = entry.offer;
    return [
      "Angebot",
      o.kontakt.name,
      o.pfad,
      o.notiz,
      ...o.fassungen.flatMap((f) => [f.datei.name, f.aenderung]),
    ];
  }
  const d = entry.document;
  return [
    d.titel,
    d.beschreibung,
    d.datei.name,
    ...(d.chat?.teilnehmer ?? []),
    ...d.positionen.map((p) => p.pfad),
  ];
};

const dateOf = (entry: ListEntry) => (entry.art === "angebot" ? entry.offer.datum : entry.document.datum);

export function DocumentsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("alle");
  const documents = useData<DocumentInfo[]>("dokumente_lesen", { mitArchivierten: showArchived });
  const offers = useData<OfferInfo[]>("angebote_lesen", { mitArchivierten: showArchived });
  const readOnly = useStand() !== undefined;
  const params = useSearch({ strict: false });
  const navigate = useNavigate();
  const open = (target: { dokument?: string; angebot?: string }) =>
    void navigate({ to: "/dokumente", search: target });
  // Ein neues Angebot, vielleicht schon mit hineingezogenem PDF.
  const [offering, setOffering] = useState<{ file: FileRef | null } | null>(null);

  const resetRef = useRef<() => void>(null);
  const client = useQueryClient();
  const duplicate = useDuplicateDialog("Öffnen");
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      // Im Reiter „Angebote“ wird aus einem PDF ein Angebot, das noch Position, Anbieter und Betrag braucht.
      if (kind === "angebote") {
        setOffering({ file: await uploadFile(files[0]!) });
        return [];
      }
      // Wer im Reiter „Pläne“ hochlädt, legt Pläne an.
      return addDocuments(files, kind === "plaene", duplicate.ask);
    },
    // Bei einer einzelnen Datei gleich Titel und Zuordnung anbieten.
    onSuccess: (filed) => {
      if (filed.length !== 1) return;
      const [one] = filed;
      open(one!.art === "angebot" ? { angebot: one!.id } : { dokument: one!.id });
    },
    onSettled: () => {
      resetRef.current?.();
      // Die Liste nicht allein der Live-Meldung überlassen: Sie kann direkt nach dem Seitenaufruf fehlen.
      void client.invalidateQueries({ queryKey: ["dokumente_lesen"] });
    },
  });

  const text = search.toLocaleLowerCase("de");
  const entries: ListEntry[] = [
    ...(kind === "alle" || kind === "angebote"
      ? (offers.data ?? []).map((offer) => ({ art: "angebot" as const, offer }))
      : []),
    ...(kind === "angebote"
      ? []
      : (documents.data ?? [])
          .filter(
            (d) =>
              kind === "alle" ||
              (kind === "plaene" ? d.plan : kind === "chats" ? d.chat !== null : d.mail !== null),
          )
          .map((document) => ({ art: "doc" as const, document }))),
  ];
  const visible = entries
    .filter((entry) => searchText(entry).join(" ").toLocaleLowerCase("de").includes(text))
    .sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  const error = documents.error ?? offers.error;
  const loaded = documents.data && offers.data;

  return (
    <>
      <DropZone mih="70dvh" disabled={readOnly} onFiles={(files) => upload.mutate(files)}>
        <Stack>
          <Group justify="space-between">
            <Title order={2}>Dokumente</Title>
            {!readOnly && kind === "angebote" && (
              <Button leftSection={<IconPlus size={16} />} onClick={() => setOffering({ file: null })}>
                Angebot erfassen
              </Button>
            )}
            {!readOnly && kind !== "angebote" && (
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
              { value: "angebote", label: "Angebote" },
              { value: "mails", label: "E-Mails" },
              { value: "chats", label: "Chats" },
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
          {error && <Alert color="red">{error.message}</Alert>}
          {!loaded && !error && <Loader />}
          {loaded && visible.length === 0 && <Text c="dimmed">Keine Dokumente.</Text>}
          <DocumentList
            entries={visible}
            onSelect={(entry) =>
              open(entry.art === "angebot" ? { angebot: entry.offer.id } : { dokument: entry.document.id })
            }
          />
        </Stack>
      </DropZone>
      <DocumentDrawer id={params.dokument ?? null} onClose={() => open({})} />
      <OfferDrawer id={params.angebot ?? null} onClose={() => open({})} />
      <Modal opened={offering !== null} onClose={() => setOffering(null)} title="Angebot erfassen">
        {offering && (
          <OfferForm
            file={offering.file}
            onDone={(id) => {
              setOffering(null);
              if (id) open({ angebot: id });
            }}
          />
        )}
      </Modal>
      {duplicate.dialog}
    </>
  );
}
