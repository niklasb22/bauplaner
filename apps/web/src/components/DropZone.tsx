import { Alert, Box, type BoxProps, Text } from "@mantine/core";
import { type DragEvent, type ReactNode, useEffect, useState } from "react";

const hasFiles = (event: { dataTransfer: DataTransfer | null }) =>
  event.dataTransfer?.types.includes("Files") ?? false;

/** Daneben fallen gelassene Dateien würde der Browser öffnen und dabei die App verlassen. */
export function useNoStrayDrops() {
  useEffect(() => {
    const block = (event: globalThis.DragEvent) => {
      if (event.defaultPrevented || !hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
    };
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    return () => {
      window.removeEventListener("dragover", block);
      window.removeEventListener("drop", block);
    };
  }, []);
}

export interface Accept {
  types: RegExp;
  /** Wird angezeigt, wenn keine der Dateien passt. */
  message: string;
}

export const onlyPdf: Accept = { types: /^application\/pdf$/, message: "Hier bitte ein PDF ablegen." };
export const pdfOrImage: Accept = {
  types: /^(application\/pdf|image\/.+)$/,
  message: "Hier bitte ein PDF oder Bild ablegen.",
};

interface Props extends BoxProps {
  onFiles(files: File[]): void;
  accept?: Accept;
  disabled?: boolean;
  children: ReactNode;
}

/** Fläche, auf die sich Dateien ziehen lassen. Die Knöpfe zum Auswählen bleiben daneben bestehen. */
export function DropZone({ onFiles, accept, disabled, children, ...box }: Props) {
  const [over, setOver] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);

  const drag = (event: DragEvent) => {
    if (disabled || !hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    setOver(true);
  };
  const drop = (event: DragEvent) => {
    setOver(false);
    // Hat ein Textfeld darin die Dateien schon genommen, ist nichts mehr zu tun.
    if (disabled || !hasFiles(event) || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    const files = [...event.dataTransfer.files].filter((f) => !accept || accept.types.test(f.type));
    setRejected(files.length ? null : (accept?.message ?? null));
    if (files.length) onFiles(files);
  };

  return (
    <Box
      {...box}
      data-dropzone
      pos="relative"
      onDragEnter={drag}
      onDragOver={drag}
      onDragLeave={(event: DragEvent) => {
        // Beim Wechsel zwischen Kindelementen bleibt die Markierung stehen.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={drop}
      style={{
        outline: over ? "2px dashed var(--mantine-primary-color-filled)" : undefined,
        outlineOffset: 4,
        borderRadius: 4,
      }}
    >
      {children}
      {rejected && (
        <Alert color="red" mt="xs" withCloseButton onClose={() => setRejected(null)}>
          {rejected}
        </Alert>
      )}
      {over && (
        <Text
          role="status"
          size="sm"
          fw={600}
          px="sm"
          py={4}
          pos="absolute"
          top={0}
          left="50%"
          bg="var(--mantine-primary-color-filled)"
          c="white"
          style={{ transform: "translateX(-50%)", borderRadius: 4, pointerEvents: "none", zIndex: 5 }}
        >
          Zum Hochladen hier ablegen
        </Text>
      )}
    </Box>
  );
}
