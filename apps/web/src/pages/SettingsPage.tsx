import type { ProjectOverview } from "@bauplaner/core";
import {
  Alert,
  Button,
  Card,
  FileButton,
  Group,
  Modal,
  NumberInput,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useMutation } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { type FormEvent, useRef, useState } from "react";
import { restore, useCommand, useProject, useStand } from "../api.ts";
import { AboutCard } from "../components/AboutCard.tsx";
import { FieldSettings, LocationSettings } from "../components/DiarySettings.tsx";
import { DocumentDrawer } from "../components/DocumentDrawer.tsx";
import { ExportCard } from "../components/ExportCard.tsx";
import { SaveBar } from "../components/SaveBar.tsx";
import { StatisticsCard } from "../components/StatisticsCard.tsx";
import { WarningsCard } from "../components/WarningsCard.tsx";
import { InPlace } from "../documentLink.ts";
import { moneyInput } from "../format.ts";
import { changedFields, useDraft } from "../useDraft.ts";

const toDraft = (p: ProjectOverview) => ({
  name: p.name,
  projektstart: p.projektstart,
  warnschwelleProzent: p.kostenwarnung.prozent as number | string,
  warnschwelleBetrag: p.kostenwarnung.mindestbetrag as number | string,
});

/** Leere Zahlenfelder bedeuten „unverändert“. */
const numbers = (changes: Partial<ReturnType<typeof toDraft>>) => {
  const { warnschwelleProzent: percent, warnschwelleBetrag: amount, ...rest } = changes;
  return {
    ...rest,
    ...(percent !== undefined && percent !== "" && { warnschwelleProzent: Number(percent) }),
    ...(amount !== undefined && amount !== "" && { warnschwelleBetrag: Number(amount) }),
  };
};

function Settings({ project }: { project: ProjectOverview }) {
  const readOnly = useStand() !== undefined;
  const form = useDraft(project, (p) => p.version, toDraft);
  const save = useCommand((result) => form.accept(result.geaendert));
  const { draft, set } = form;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      name: "einstellungen_aendern",
      input: { ...numbers(changedFields(draft, toDraft(form.base))), erwarteteVersion: form.version },
    });
  };

  return (
    <Card withBorder component="form" onSubmit={submit}>
      <Stack>
        <Title order={3}>Projekt</Title>
        <TextInput
          label="Projektname"
          required
          disabled={readOnly}
          value={draft.name}
          onChange={(e) => set("name", e.target.value)}
        />
        <DateInput
          label="Projektstart"
          placeholder="TT.MM.JJJJ"
          valueFormat="DD.MM.YYYY"
          clearable
          disabled={readOnly}
          value={draft.projektstart}
          onChange={(value) => set("projektstart", value)}
        />
        <Group grow align="flex-end">
          <NumberInput
            label="Kostenwarnung ab Aufschlag"
            suffix=" %"
            min={0}
            disabled={readOnly}
            value={draft.warnschwelleProzent}
            onChange={(value) => set("warnschwelleProzent", value)}
          />
          <NumberInput
            label="und ab mindestens"
            {...moneyInput}
            disabled={readOnly}
            value={draft.warnschwelleBetrag}
            onChange={(value) => set("warnschwelleBetrag", value)}
          />
        </Group>
        {!readOnly && (
          <SaveBar
            dirty={form.dirty}
            pending={save.isPending}
            error={save.error}
            onDiscard={() => {
              form.reset();
              save.reset();
            }}
          />
        )}
      </Stack>
    </Card>
  );
}

function Backup() {
  const [file, setFile] = useState<File | null>(null);
  const [opened, setOpened] = useState(false);
  const resetRef = useRef<() => void>(null);
  const upload = useMutation({ mutationFn: restore, onSettled: () => setOpened(false) });
  return (
    <Card withBorder>
      <Stack>
        <Title order={3}>Datensicherung</Title>
        <Group>
          <Button component="a" href="/api/backup" download>
            Backup herunterladen
          </Button>
          <FileButton
            accept=".zip"
            resetRef={resetRef}
            onChange={(selected) => {
              setFile(selected);
              setOpened(selected !== null);
              // Dieselbe Datei soll erneut gewählt werden können.
              resetRef.current?.();
            }}
          >
            {(props) => (
              <Button {...props} variant="default" loading={upload.isPending}>
                Backup einspielen…
              </Button>
            )}
          </FileButton>
        </Group>
        {upload.error && <Alert color="red">{upload.error.message}</Alert>}
        {upload.data && <Alert color="green">Wiederhergestellt ({upload.data.ereignisse} Änderungen).</Alert>}
      </Stack>
      <Modal opened={opened} onClose={() => setOpened(false)} title="Backup einspielen?">
        <Stack>
          <Text>
            Der aktuelle Datenstand wird durch „{file?.name}“ ersetzt. Vorher wird er automatisch gesichert.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setOpened(false)}>
              Abbrechen
            </Button>
            <Button color="red" loading={upload.isPending} onClick={() => file && upload.mutate(file)}>
              Einspielen
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}

export function SettingsPage() {
  const project = useProject();
  const readOnly = useStand() !== undefined;
  return (
    <Stack>
      <Title order={2}>Einstellungen</Title>
      <InPlace value="einstellungen">
        <WarningsCard />
        <WarningDrawer />
      </InPlace>
      {project.error && <Alert color="red">{project.error.message}</Alert>}
      {project.data && <Settings project={project.data} />}
      {project.data && <LocationSettings project={project.data} />}
      <FieldSettings />
      {!readOnly && <ExportCard />}
      {!readOnly && <Backup />}
      <StatisticsCard />
      <Card withBorder>
        <Stack align="flex-start">
          <Title order={3}>Zeitachse</Title>
          <Text size="sm">Wann was geändert wurde, mit Ansicht früherer Stände.</Text>
          <Button variant="default" renderRoot={(props) => <Link {...props} to="/zeitachse" />}>
            Zeitachse öffnen
          </Button>
        </Stack>
      </Card>
      <AboutCard />
    </Stack>
  );
}

/** Die in einer Warnung geöffnete E-Mail geht über den Einstellungen auf. */
function WarningDrawer() {
  const document = useSearch({ strict: false }).dokument ?? null;
  const navigate = useNavigate();
  return <DocumentDrawer id={document} onClose={() => void navigate({ to: "/einstellungen" })} />;
}
