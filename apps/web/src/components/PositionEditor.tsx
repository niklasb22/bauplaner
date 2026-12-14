import { type PositionDetail, type PositionStatus, positionStatus, statusLabels } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Divider,
  Group,
  Loader,
  NumberInput,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { Link } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { useCommand, useData, useStand } from "../api.ts";
import { formatDate, formatRange } from "../format.ts";
import { changedFields, useDraft } from "../useDraft.ts";
import { ContactSelect } from "./ContactSelect.tsx";
import { CostSection } from "./CostSection.tsx";
import { History } from "./History.tsx";
import { LinkedTasks } from "./LinkedTasks.tsx";
import { PositionDocuments } from "./PositionDocuments.tsx";
import { SaveBar } from "./SaveBar.tsx";
import { Dependencies } from "./ScheduleSection.tsx";
import { WikiLinks } from "./WikiLinks.tsx";

const toDraft = (p: PositionDetail) => ({
  name: p.name,
  status: p.status,
  fortschritt: p.fortschritt as number | string,
  dauerTage: (p.dauerTage ?? "") as number | string,
  kontakt: p.kontakt?.id ?? null,
  eigenleistung: p.eigenleistung,
  beschreibung: p.beschreibung,
  fruehestens: p.fruehestens,
  istStart: p.istStart,
  istEnde: p.istEnde,
});

export function PositionEditor({ id }: { id: string }) {
  const position = useData<PositionDetail>("position_lesen", { position: id });
  if (position.error && !position.data) return <Alert color="red">{position.error.message}</Alert>;
  if (!position.data) return <Loader />;
  return <Form position={position.data} />;
}

function Form({ position }: { position: PositionDetail }) {
  const readOnly = useStand() !== undefined || position.archiviert;
  const form = useDraft(position, (p) => p.version, toDraft);
  const save = useCommand((result) => form.accept(result.geaendert));
  const { draft, set, base } = form;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { dauerTage, fortschritt, ...rest } = changedFields(draft, toDraft(base));
    save.mutate({
      name: "position_aendern",
      input: {
        position: position.id,
        erwarteteVersion: form.version,
        ...rest,
        ...(dauerTage !== undefined && { dauerTage: dauerTage === "" ? null : Number(dauerTage) }),
        ...(fortschritt !== undefined && { fortschritt: Number(fortschritt) }),
      },
    });
  };

  const date = (key: "fruehestens" | "istStart" | "istEnde", label: string) => (
    <DateInput
      label={label}
      placeholder="TT.MM.JJJJ"
      valueFormat="DD.MM.YYYY"
      clearable
      disabled={readOnly}
      value={draft[key]}
      onChange={(value) => set(key, value)}
    />
  );

  return (
    <Stack>
      <Stack component="form" onSubmit={submit}>
        <Text size="sm" c="dimmed">
          {position.pfad}
        </Text>
        {position.archiviert && <Alert>Diese Position ist archiviert.</Alert>}
        <TextInput
          label="Name"
          required
          disabled={readOnly}
          value={draft.name}
          onChange={(e) => set("name", e.target.value)}
        />
        <Select
          label="Status"
          disabled={readOnly}
          allowDeselect={false}
          data={positionStatus.options.map((value) => ({ value, label: statusLabels[value] }))}
          value={draft.status}
          onChange={(value) => set("status", value as PositionStatus)}
        />
        <NumberInput
          label="Fortschritt"
          suffix=" %"
          min={0}
          max={100}
          clampBehavior="strict"
          allowDecimal={false}
          disabled={readOnly || position.berechnet}
          description={position.berechnet ? "Aus den Unterpositionen berechnet" : undefined}
          value={position.berechnet ? position.fortschritt : draft.fortschritt}
          onChange={(value) => set("fortschritt", value)}
        />
        <NumberInput
          label="Dauer (Tage)"
          min={0}
          allowDecimal={false}
          disabled={readOnly || position.berechnet}
          description={position.berechnet ? "Summe der Unterpositionen" : undefined}
          value={position.berechnet ? (position.dauerTage ?? "") : draft.dauerTage}
          onChange={(value) => set("dauerTage", value)}
        />
        <Switch
          label="Eigenleistung"
          disabled={readOnly}
          checked={draft.eigenleistung}
          onChange={(e) => {
            set("eigenleistung", e.target.checked);
            if (e.target.checked) set("kontakt", null);
          }}
        />
        <ContactSelect
          label="Ausführender Kontakt"
          disabled={readOnly || draft.eigenleistung}
          value={draft.kontakt}
          onChange={(value) => set("kontakt", value)}
        />
        <Textarea
          label="Beschreibung"
          description="Markdown"
          autosize
          minRows={3}
          disabled={readOnly}
          value={draft.beschreibung}
          onChange={(e) => set("beschreibung", e.target.value)}
        />
        <Text size="sm">
          {position.termin
            ? `Geplant: ${formatRange(position.termin.start, position.termin.end)}`
            : "Noch kein Termin, dafür fehlt der Projektstart."}
        </Text>
        {date("fruehestens", "Start frühestens am")}
        {!position.berechnet && (
          <Group grow>
            {date("istStart", "Tatsächlicher Start")}
            {date("istEnde", "Tatsächliches Ende")}
          </Group>
        )}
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
      <Divider />
      <Dependencies position={position} readOnly={readOnly} />
      <Divider />
      <CostSection position={position} readOnly={readOnly} />
      <Divider />
      <LinkedTasks tasks={position.aufgaben} owner={{ position: position.id }} />
      <PositionDocuments position={position.id} />
      <WikiLinks pages={position.wissen} />
      {position.erwaehnungen.length > 0 && (
        <>
          <Divider />
          <Title order={4}>Erwähnt im Tagebuch</Title>
          {position.erwaehnungen.map((hit) => (
            <div key={`${hit.datum}-${hit.id ?? "tag"}`}>
              <Anchor
                size="sm"
                renderRoot={(props) => (
                  <Link
                    {...props}
                    to="/tagebuch/$datum"
                    params={{ datum: hit.datum }}
                    search={{ notiz: hit.id }}
                  />
                )}
              >
                {formatDate(hit.datum)} · {hit.titel}
              </Anchor>
              <Text size="xs" c="dimmed">
                {hit.auszug}
              </Text>
            </div>
          ))}
        </>
      )}
      <Divider />
      <Title order={4}>Verlauf</Title>
      <History entries={position.verlauf} />
    </Stack>
  );
}
