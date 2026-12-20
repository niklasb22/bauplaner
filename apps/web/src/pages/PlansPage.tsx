import type { DocumentInfo } from "@bauplaner/core";
import {
  ActionIcon,
  Alert,
  Button,
  Card,
  FileButton,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { IconInfoCircle, IconUpload } from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { lazy, Suspense, useRef, useState } from "react";
import { addDocuments, useData, useStand } from "../api.ts";
import { DocumentDrawer } from "../components/DocumentDrawer.tsx";
import { DropZone, pdfOrImage } from "../components/DropZone.tsx";
import { useDuplicateDialog } from "../components/DuplicateDialog.tsx";
import { fileUrl } from "../components/Markdown.tsx";
import { documentTarget } from "../documentLink.ts";
import { formatDate } from "../format.ts";

const PdfViewer = lazy(() => import("../components/PdfViewer.tsx"));

/** Schneller Zugriff auf die jeweils aktuelle Fassung; Verlauf und Angaben liegen in der Seitenleiste. */
export function PlansPage() {
  const documents = useData<DocumentInfo[]>("dokumente_lesen");
  const readOnly = useStand() !== undefined;
  const selected = useSearch({ strict: false }).dokument ?? null;
  const navigate = useNavigate();
  const select = (id: string | null) =>
    void navigate({ to: "/plaene", search: { dokument: id ?? undefined } });
  const [shown, setShown] = useState<DocumentInfo | null>(null);

  const resetRef = useRef<() => void>(null);
  const client = useQueryClient();
  const duplicate = useDuplicateDialog("Öffnen");
  const upload = useMutation({
    mutationFn: (files: File[]) => addDocuments(files, true, duplicate.ask),
    // Bei einem einzelnen Plan gleich Titel und Zuordnung anbieten.
    onSuccess: (filed) => {
      if (filed.length !== 1) return;
      const [one] = filed;
      // Vorhandene Belege direkt in der Dokumentenansicht öffnen.
      if (one!.art === "doc") select(one!.id);
      else void navigate({ to: "/dokumente", search: documentTarget(one!.art, one!.id) });
    },
    onSettled: () => {
      resetRef.current?.();
      // Die Liste nicht allein der Live-Meldung überlassen: Sie kann direkt nach dem Seitenaufruf fehlen.
      void client.invalidateQueries({ queryKey: ["dokumente_lesen"] });
    },
  });

  const plans = (documents.data ?? [])
    .filter((d) => d.plan)
    .sort((a, b) => a.titel.localeCompare(b.titel, "de"));

  return (
    <>
      <DropZone mih="70dvh" accept={pdfOrImage} disabled={readOnly} onFiles={(files) => upload.mutate(files)}>
        <Stack>
          <Group justify="space-between">
            <Title order={2}>Pläne</Title>
            {!readOnly && (
              <FileButton
                accept="application/pdf,image/*"
                resetRef={resetRef}
                onChange={(file) => file && upload.mutate([file])}
              >
                {(props) => (
                  <Button {...props} leftSection={<IconUpload size={16} />} loading={upload.isPending}>
                    Plan hochladen
                  </Button>
                )}
              </FileButton>
            )}
          </Group>
          {upload.error && <Alert color="red">{upload.error.message}</Alert>}
          {documents.error && !documents.data && <Alert color="red">{documents.error.message}</Alert>}
          {!documents.data && !documents.error && <Loader />}
          {documents.data && plans.length === 0 && <Text c="dimmed">Noch keine Pläne.</Text>}
          {plans.map((plan) => {
            const current = plan.fassungen.at(-1);
            return (
              <Card key={plan.id} withBorder>
                <Group wrap="nowrap">
                  <UnstyledButton flex={1} miw={0} onClick={() => setShown(plan)}>
                    <Text fw={500} style={{ overflowWrap: "anywhere" }}>
                      {plan.titel}
                    </Text>
                    <Text size="sm" c="dimmed">
                      Fassung {plan.fassungen.length}
                      {current && ` vom ${formatDate(current.datum)}`}
                    </Text>
                    {current?.aenderung && <Text size="sm">{current.aenderung}</Text>}
                    {plan.positionen.length > 0 && (
                      <Text size="sm" c="dimmed">
                        {plan.positionen.map((p) => p.pfad).join(" · ")}
                      </Text>
                    )}
                  </UnstyledButton>
                  <ActionIcon
                    variant="subtle"
                    size="lg"
                    aria-label={`Angaben und Fassungen: ${plan.titel}`}
                    onClick={() => select(plan.id)}
                  >
                    <IconInfoCircle size={20} />
                  </ActionIcon>
                </Group>
              </Card>
            );
          })}
        </Stack>
      </DropZone>
      {/* Außerhalb der Ablagefläche, sonst würde dort Abgelegtes zu einem neuen Plan. */}
      <Modal opened={shown !== null} onClose={() => setShown(null)} title={shown?.titel} fullScreen>
        {shown && <Sheet file={shown.datei} title={shown.titel} />}
      </Modal>
      <DocumentDrawer id={selected} onClose={() => select(null)} />
      {duplicate.dialog}
    </>
  );
}

function Sheet({ file, title }: { file: DocumentInfo["datei"]; title: string }) {
  const url = fileUrl(file.hash);
  return (
    <Stack align="flex-start">
      <Button component="a" variant="light" size="compact-sm" href={url} target="_blank" rel="noreferrer">
        In neuem Tab öffnen
      </Button>
      {file.mimeType === "application/pdf" ? (
        <div style={{ width: "100%" }}>
          <Suspense fallback={<Loader />}>
            <PdfViewer url={url} />
          </Suspense>
        </div>
      ) : (
        <img src={url} alt={title} style={{ maxWidth: "100%" }} />
      )}
    </Stack>
  );
}
