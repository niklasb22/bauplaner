import { Alert, Anchor, Button, FileButton, Group, Input, Loader, Modal, Text } from "@mantine/core";
import { IconEye, IconUpload } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";
import { uploadFile } from "../api.ts";
import { DropZone, onlyPdf } from "./DropZone.tsx";
import { fileUrl } from "./Markdown.tsx";

const PdfViewer = lazy(() => import("./PdfViewer.tsx"));

export interface FileRef {
  hash: string;
  name: string;
}

export function PdfButton({ file, label = "Ansehen" }: { file: FileRef; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="compact-sm"
        variant="subtle"
        leftSection={<IconEye size={16} />}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <Modal opened={open} onClose={() => setOpen(false)} title={file.name} size="xl">
        <Anchor href={fileUrl(file.hash)} target="_blank" rel="noreferrer" size="sm">
          In neuem Tab öffnen
        </Anchor>
        <Suspense fallback={<Loader />}>{open && <PdfViewer url={fileUrl(file.hash)} />}</Suspense>
      </Modal>
    </>
  );
}

/** PDF hochladen, ansehen, ersetzen. */
export function PdfField({
  value,
  onChange,
  disabled,
}: {
  value: FileRef | null;
  onChange(file: FileRef): void;
  disabled?: boolean;
}) {
  const upload = useMutation({ mutationFn: uploadFile, onSuccess: onChange });
  return (
    <Input.Wrapper label="PDF">
      <DropZone accept={onlyPdf} disabled={disabled} onFiles={(files) => upload.mutate(files[0]!)}>
        <Group gap="xs">
          {value ? <Text size="sm">{value.name}</Text> : <Text size="sm">Noch keine Datei.</Text>}
          {value && <PdfButton file={value} />}
          {!disabled && (
            <FileButton accept="application/pdf" onChange={(file) => file && upload.mutate(file)}>
              {(props) => (
                <Button
                  {...props}
                  size="compact-sm"
                  variant="light"
                  leftSection={<IconUpload size={16} />}
                  loading={upload.isPending}
                >
                  {value ? "Ersetzen" : "PDF wählen"}
                </Button>
              )}
            </FileButton>
          )}
        </Group>
      </DropZone>
      {upload.error && <Alert color="red">{upload.error.message}</Alert>}
    </Input.Wrapper>
  );
}
