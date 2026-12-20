import type { DocumentInfo, InvoiceInfo, OfferInfo } from "@bauplaner/core";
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
import { InvoiceDrawer } from "../components/InvoiceForm.tsx";
import { OfferDrawer } from "../components/OfferDrawer.tsx";
import type { FileRef } from "../components/PdfFile.tsx";
import { documentTarget } from "../documentLink.ts";

const searchText = (entry: ListEntry) => {
  if (entry.art === "rechnung") {
    const i = entry.item;
    return [
      "Rechnung",
      i.kontakt.name,
      i.nummer,
      i.notiz,
      i.status,
      i.datei?.name,
      ...i.aufteilung.map((a) => a.pfad),
    ];
  }
  if (entry.art === "angebot") {
    const o = entry.item;
    return [
      "Angebot",
      o.kontakt.name,
      o.pfad,
      o.notiz,
      ...o.fassungen.flatMap((f) => [f.datei.name, f.aenderung]),
    ];
  }
  const d = entry.item;
  return [
    d.titel,
    d.beschreibung,
    d.datei.name,
    ...(d.chat?.teilnehmer ?? []),
    ...d.positionen.map((p) => p.pfad),
  ];
};

export function DocumentsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("alle");
  const documents = useData<DocumentInfo[]>("dokumente_lesen", { mitArchivierten: showArchived });
  const offers = useData<OfferInfo[]>("angebote_lesen", { mitArchivierten: showArchived });
  const invoices = useData<InvoiceInfo[]>("rechnungen_lesen", { mitArchivierten: true });
  const financial = kind === "angebote" || kind === "rechnungen";
  const [invoiceFile, setInvoiceFile] = useState<FileRef | null>(null);
  const readOnly = useStand() !== undefined;
  const params = useSearch({ strict: false });
  const client = useQueryClient();
  const navigate = useNavigate();
  const open = (target: { dokument?: string; angebot?: string; rechnung?: string }) =>
    void navigate({ to: "/dokumente", search: target });
  const selectInvoice = (id?: string) => {
    setInvoiceFile(null);
    if (id && id !== "neu") void client.invalidateQueries({ queryKey: ["rechnungen_lesen"] });
    open({ rechnung: id });
  };
  // Ein neues Angebot, vielleicht schon mit hineingezogenem PDF.
  const [offering, setOffering] = useState<{ file: FileRef | null } | null>(null);

  const resetRef = useRef<() => void>(null);
  const duplicate = useDuplicateDialog("Öffnen");
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      if (financial) {
        if (files.length !== 1 || files[0]!.type !== "application/pdf")
          throw new Error("Bitte genau ein PDF ablegen.");
        const file = files[0]!;
        const info = await uploadFile(file);
        if (info.dokumente.length) {
          const choice = await duplicate.ask(file, info.dokumente, true);
          if (choice.art === "vorhanden") return [choice.ziel];
          if (choice.art === "abbrechen") return [];
        }
        if (kind === "angebote") setOffering({ file: info });
        else {
          setInvoiceFile(info);
          open({ rechnung: "neu" });
        }
        return [];
      }
      // Wer im Reiter „Pläne“ hochlädt, legt Pläne an.
      return addDocuments(files, kind === "plaene", duplicate.ask);
    },
    // Bei einer einzelnen Datei gleich Titel und Zuordnung anbieten.
    onSuccess: (filed) => {
      if (filed.length !== 1) return;
      const [one] = filed;
      open(documentTarget(one!.art, one!.id));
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
      ? (offers.data ?? []).map((item) => ({ art: "angebot" as const, item }))
      : []),
    ...(kind === "alle" || kind === "rechnungen"
      ? (invoices.data ?? [])
          .filter((i) => showArchived || !i.archiviert)
          .map((item) => ({ art: "rechnung" as const, item }))
      : []),
    ...(financial
      ? []
      : (documents.data ?? [])
          .filter(
            (d) =>
              kind === "alle" ||
              (kind === "plaene" ? d.plan : kind === "chats" ? d.chat !== null : d.mail !== null),
          )
          .map((item) => ({ art: "doc" as const, item }))),
  ];
  const visible = entries
    .filter((entry) => searchText(entry).join(" ").toLocaleLowerCase("de").includes(text))
    .sort((a, b) => (b.item.datum ?? "").localeCompare(a.item.datum ?? ""));
  const error = documents.error ?? offers.error ?? invoices.error;
  const loaded = documents.data && offers.data && invoices.data;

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
            {!readOnly && kind === "rechnungen" && (
              <Button leftSection={<IconPlus size={16} />} onClick={() => selectInvoice("neu")}>
                Rechnung erfassen
              </Button>
            )}
            {!readOnly && !financial && (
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
            fullWidth
            className="document-filters"
            value={kind}
            onChange={setKind}
            data={[
              { value: "alle", label: "Alle" },
              { value: "plaene", label: "Pläne" },
              { value: "angebote", label: "Angebote" },
              { value: "rechnungen", label: "Rechnungen" },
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
            onSelect={(entry) => open(documentTarget(entry.art, entry.item.id))}
          />
        </Stack>
      </DropZone>
      <DocumentDrawer id={params.dokument ?? null} onClose={() => open({})} />
      <InvoiceDrawer
        selected={params.rechnung ?? null}
        invoices={invoices.data}
        file={invoiceFile}
        onSelect={selectInvoice}
      />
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
