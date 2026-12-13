import {
  defaultExportOptions,
  type ExportOptions,
  type ExportSection,
  exportSections,
} from "@bauplaner/core";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Group,
  Input,
  Modal,
  Progress,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconDownload, IconFileExport } from "@tabler/icons-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { exportStatus, startExport } from "../api.ts";

const STORAGE = "bauplaner.export";

/** Die zuletzt gewählten Optionen sind vorausgewählt (EX-02). */
function lastOptions(): ExportOptions {
  try {
    const { bekannt, ...stored } = JSON.parse(localStorage.getItem(STORAGE) ?? "{}");
    const options: ExportOptions = { ...defaultExportOptions, ...stored };
    // Neu hinzugekommene Abschnitte sind angehakt, bis man sie abwählt.
    // Ohne Merkliste stammt die Auswahl von vor diesen Abschnitten.
    const later = ["wissen", "aufgaben", "angebote", "dokumente"];
    const known: string[] = bekannt ?? defaultExportOptions.abschnitte.filter((a) => !later.includes(a));
    const added = defaultExportOptions.abschnitte.filter((a) => !known.includes(a));
    return { ...options, abschnitte: [...options.abschnitte, ...added] };
  } catch {
    return defaultExportOptions;
  }
}

export function ExportCard() {
  const [opened, setOpened] = useState(false);
  const [options, setOptions] = useState(lastOptions);
  const [jobId, setJobId] = useState<string | null>(null);
  const set = (change: Partial<ExportOptions>) => setOptions((old) => ({ ...old, ...change }));
  const start = useMutation({
    mutationFn: startExport,
    onSuccess: (job) => setJobId(job.id),
  });
  const job = useQuery({
    queryKey: ["export", jobId],
    queryFn: () => exportStatus(jobId!),
    enabled: jobId !== null,
    refetchInterval: (query) => (query.state.data?.status === "laeuft" ? 700 : false),
  });
  const running = start.isPending || job.data?.status === "laeuft";

  const submit = () => {
    localStorage.setItem(STORAGE, JSON.stringify({ ...options, bekannt: defaultExportOptions.abschnitte }));
    setJobId(null);
    start.mutate(options);
    setOpened(false);
  };

  const date = (key: "von" | "bis", label: string) => (
    <DateInput
      label={label}
      placeholder="TT.MM.JJJJ"
      valueFormat="DD.MM.YYYY"
      clearable
      value={options[key]}
      onChange={(value) => set({ [key]: value })}
    />
  );

  return (
    <Card withBorder>
      <Stack>
        <Title order={3}>PDF-Export</Title>
        <Group>
          <Button
            leftSection={<IconFileExport size={16} />}
            loading={running}
            onClick={() => setOpened(true)}
          >
            Als PDF exportieren…
          </Button>
          {job.data?.status === "fertig" && (
            <Button
              component="a"
              variant="light"
              leftSection={<IconDownload size={16} />}
              href={`/api/export/${jobId}/datei`}
              download
            >
              PDF herunterladen
            </Button>
          )}
        </Group>
        {job.data?.status === "laeuft" && (
          <div>
            <Text size="sm">{job.data.schritt}</Text>
            <Progress value={job.data.fortschritt} animated aria-label="Fortschritt des Exports" />
          </div>
        )}
        {job.data?.warnungen.map((warning) => (
          <Alert key={warning} color="yellow">
            {warning}
          </Alert>
        ))}
        {(start.error ?? job.error) && <Alert color="red">{(start.error ?? job.error)!.message}</Alert>}
        {job.data?.status === "fehler" && <Alert color="red">{job.data.fehler}</Alert>}
      </Stack>

      <Modal opened={opened} onClose={() => setOpened(false)} title="PDF-Export">
        <Stack>
          <Checkbox.Group
            label="Abschnitte"
            value={options.abschnitte}
            onChange={(value) => set({ abschnitte: value as ExportSection[] })}
          >
            <Stack gap={6} mt={6}>
              {Object.entries(exportSections).map(([value, label]) => (
                <Checkbox key={value} value={value} label={label} />
              ))}
            </Stack>
          </Checkbox.Group>
          {options.abschnitte.includes("tagebuch") && (
            <Group grow>
              {date("von", "Tagebuch von")}
              {date("bis", "bis")}
            </Group>
          )}
          <Checkbox
            label="Rechnungs-PDFs anhängen"
            checked={options.rechnungsPdfs}
            onChange={(e) => set({ rechnungsPdfs: e.target.checked })}
          />
          <Checkbox
            label="Angebots-PDFs anhängen"
            checked={options.angebotsPdfs}
            onChange={(e) => set({ angebotsPdfs: e.target.checked })}
          />
          {options.abschnitte.includes("dokumente") && (
            <Checkbox
              label="Dokument- und Plan-PDFs anhängen"
              checked={options.dokumentPdfs}
              onChange={(e) => set({ dokumentPdfs: e.target.checked })}
            />
          )}
          {options.abschnitte.includes("emails") && (
            <Checkbox
              label="E-Mails formatiert drucken"
              checked={options.mailsFormatiert}
              onChange={(e) => set({ mailsFormatiert: e.target.checked })}
            />
          )}
          <Input.Wrapper label="Bilder">
            <SegmentedControl
              fullWidth
              value={options.bilder}
              onChange={(value) => set({ bilder: value as ExportOptions["bilder"] })}
              data={[
                { value: "reduziert", label: "reduziert (kleinere Datei)" },
                { value: "voll", label: "volle Auflösung" },
              ]}
            />
          </Input.Wrapper>
          <Button onClick={submit} disabled={options.abschnitte.length === 0}>
            Export starten
          </Button>
        </Stack>
      </Modal>
    </Card>
  );
}
