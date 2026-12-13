// pdf.js, weil eingebettete PDFs z. B. in Safari auf dem iPhone nur die erste Seite zeigen.
import { Alert, Loader, Stack } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export default function PdfViewer({ url }: { url: string }) {
  const [pages, setPages] = useState(0);
  const { ref, width } = useElementSize();
  return (
    <div ref={ref}>
      <Document
        file={url}
        // Sonst landet eine beschädigte Datei bei der Fehlergrenze und reißt die ganze Ansicht mit.
        suspense={false}
        loading={<Loader />}
        error={<Alert color="red">Das PDF lässt sich nicht anzeigen. Bitte herunterladen.</Alert>}
        onLoadSuccess={(pdf) => setPages(pdf.numPages)}
      >
        <Stack gap="xs">
          {Array.from({ length: pages }, (_, i) => (
            <Page
              key={i + 1}
              pageNumber={i + 1}
              width={width || undefined}
              renderTextLayer={false}
              renderAnnotationLayer={false}
            />
          ))}
        </Stack>
      </Document>
    </div>
  );
}
