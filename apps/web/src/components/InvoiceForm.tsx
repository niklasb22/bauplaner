import type { InvoiceInfo, InvoiceStatus } from "@bauplaner/core";
import {
  ActionIcon,
  Alert,
  Button,
  Drawer,
  Group,
  Input,
  Loader,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconPlus, IconX } from "@tabler/icons-react";
import type { FormEvent } from "react";
import { flatten, useCommand, usePositions, useStand } from "../api.ts";
import { formatMoney, moneyInput } from "../format.ts";
import { useDraft } from "../useDraft.ts";
import { ContactSelect } from "./ContactSelect.tsx";
import { PdfField } from "./PdfFile.tsx";
import { SaveBar } from "./SaveBar.tsx";

interface Share {
  position: string | null;
  wert: number | string;
}

const toDraft = (i: InvoiceInfo) => ({
  kontakt: i.kontakt.id as string | null,
  status: i.status,
  betrag: (i.betrag || "") as number | string,
  nummer: i.nummer,
  datum: i.datum,
  faellig: i.faellig,
  bezahltAm: i.bezahltAm,
  notiz: i.notiz,
  datei: i.datei,
  einheit: "betrag" as "betrag" | "prozent",
  aufteilung: i.aufteilung.map((a): Share => ({ position: a.positionId, wert: a.betrag })),
});

const emptyInvoice: InvoiceInfo = {
  id: "",
  kontakt: { id: "", name: "" },
  status: "offen",
  betrag: 0,
  nummer: "",
  datum: null,
  faellig: null,
  bezahltAm: null,
  notiz: "",
  datei: null,
  aufteilung: [],
  ueberfaellig: false,
  archiviert: false,
  version: 0,
};

export function InvoiceDrawer({
  selected,
  invoices,
  file,
  onSelect,
}: {
  selected: string | null;
  invoices?: InvoiceInfo[];
  file?: InvoiceInfo["datei"];
  onSelect(id?: string): void;
}) {
  const current = invoices?.find((i) => i.id === selected);
  const creating = selected === "neu";
  return (
    <Drawer
      opened={selected !== null}
      onClose={() => onSelect()}
      position="right"
      size="lg"
      title={creating ? "Neue Rechnung" : "Rechnung"}
    >
      {creating && <InvoiceForm invoice={{ ...emptyInvoice, datei: file ?? null }} onCreated={onSelect} />}
      {selected && !creating && !current && (invoices ? <Alert>Rechnung nicht gefunden.</Alert> : <Loader />)}
      {current && <InvoiceForm key={current.id} invoice={current} />}
    </Drawer>
  );
}

function InvoiceForm({ invoice, onCreated }: { invoice: InvoiceInfo; onCreated?(id: string): void }) {
  const historic = useStand() !== undefined;
  const readOnly = historic || invoice.archiviert;
  const isNew = invoice.id === "";
  const form = useDraft(invoice, (i) => i.version, toDraft);
  const save = useCommand((result) => form.accept(result.geaendert));
  const archive = useCommand();
  const positions = usePositions(true);
  const { draft, set } = form;
  const options = flatten(positions.data ?? [])
    .filter((p) => !p.archiviert || draft.aufteilung.some((s) => s.position === p.id))
    .map((p) => ({ value: p.id, label: p.pfad }));

  const amount = Number(draft.betrag) || 0;
  const shared = draft.aufteilung.reduce((sum, s) => sum + (Number(s.wert) || 0), 0);
  const single = draft.aufteilung.length === 1;
  const rest = (draft.einheit === "prozent" ? 100 : amount) - shared;
  const setShare = (index: number, share: Partial<Share>) =>
    set(
      "aufteilung",
      draft.aufteilung.map((s, i) => (i === index ? { ...s, ...share } : s)),
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const aufteilung = draft.aufteilung
      .filter((s) => s.position)
      .map((s) => ({
        position: s.position,
        // Bei nur einer Position gilt immer der ganze Betrag.
        ...(!single && { [draft.einheit]: Number(s.wert) || 0 }),
      }));
    const input = {
      kontakt: draft.kontakt ?? "",
      status: draft.status,
      betrag: amount,
      nummer: draft.nummer,
      datum: draft.datum,
      faellig: draft.faellig,
      ...(draft.status === "bezahlt" && { bezahltAm: draft.bezahltAm }),
      notiz: draft.notiz,
      datei: draft.datei?.hash ?? null,
      aufteilung,
    };
    if (isNew) {
      save.mutate(
        { name: "rechnung_erfassen", input },
        { onSuccess: (result) => result.id && onCreated?.(result.id) },
      );
    } else {
      save.mutate({
        name: "rechnung_aendern",
        input: { ...input, rechnung: invoice.id, erwarteteVersion: form.version },
      });
    }
  };

  const date = (key: "datum" | "faellig" | "bezahltAm", label: string) => (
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
    <Stack component="form" onSubmit={submit}>
      {invoice.archiviert && <Alert>Diese Rechnung ist archiviert.</Alert>}
      <Input.Wrapper label="Status">
        <SegmentedControl
          fullWidth
          disabled={readOnly}
          value={draft.status}
          onChange={(value) => set("status", value as InvoiceStatus)}
          data={[
            { value: "erwartet", label: "erwartet" },
            { value: "offen", label: "offen" },
            { value: "bezahlt", label: "bezahlt" },
          ]}
        />
      </Input.Wrapper>
      <ContactSelect
        label="Rechnungssteller"
        disabled={readOnly}
        value={draft.kontakt || null}
        onChange={(value) => set("kontakt", value)}
      />
      <NumberInput
        label={draft.status === "erwartet" ? "Erwarteter Betrag (brutto)" : "Betrag (brutto)"}
        required
        disabled={readOnly}
        {...moneyInput}
        value={draft.betrag}
        onChange={(value) => set("betrag", value)}
      />
      <PdfField value={draft.datei} disabled={readOnly} onChange={(file) => set("datei", file)} />
      <TextInput
        label="Rechnungsnummer"
        disabled={readOnly}
        value={draft.nummer}
        onChange={(e) => set("nummer", e.target.value)}
      />
      <Group grow>
        {date("datum", "Rechnungsdatum")}
        {date("faellig", "Fällig am")}
      </Group>
      {draft.status === "bezahlt" && date("bezahltAm", "Bezahlt am")}
      {!readOnly && draft.status !== "erwartet" && (
        <Text size="sm" c="dimmed">
          {draft.status === "offen"
            ? "Die Aufgabe „Rechnung bezahlen“ übernimmt die Fälligkeit. Abhaken markiert die Rechnung als bezahlt."
            : "Die Zahlung erscheint am Bezahltag im Tagebuch. Ohne Datumsangabe gilt heute."}
        </Text>
      )}

      <Input.Wrapper label="Positionen">
        <Stack gap="xs">
          {draft.aufteilung.length > 1 && (
            <SegmentedControl
              size="xs"
              style={{ alignSelf: "flex-start" }}
              disabled={readOnly}
              value={draft.einheit}
              onChange={(value) => set("einheit", value as "betrag" | "prozent")}
              data={[
                { value: "betrag", label: "in Euro" },
                { value: "prozent", label: "in Prozent" },
              ]}
            />
          )}
          {draft.aufteilung.map((share, index) => (
            <Group key={index} wrap="nowrap" gap="xs">
              <Select
                flex={1}
                aria-label={`Position ${index + 1}`}
                placeholder="Position"
                searchable
                disabled={readOnly}
                data={options}
                value={share.position}
                onChange={(position) => setShare(index, { position })}
              />
              {!single && (
                <NumberInput
                  w={130}
                  aria-label={`Anteil ${index + 1}`}
                  disabled={readOnly}
                  {...moneyInput}
                  suffix={draft.einheit === "prozent" ? " %" : " €"}
                  value={share.wert}
                  onChange={(wert) => setShare(index, { wert })}
                />
              )}
              {!readOnly && (
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label={`Position ${index + 1} entfernen`}
                  onClick={() =>
                    set(
                      "aufteilung",
                      draft.aufteilung.filter((_, i) => i !== index),
                    )
                  }
                >
                  <IconX size={16} />
                </ActionIcon>
              )}
            </Group>
          ))}
          {!single && draft.aufteilung.length > 0 && Math.abs(rest) > 0.001 && (
            <Text size="sm" c="orange">
              {rest > 0 ? "Noch zu verteilen: " : "Zu viel verteilt: "}
              {draft.einheit === "prozent"
                ? `${Math.abs(rest).toLocaleString("de-DE")} %`
                : formatMoney(Math.abs(rest))}
            </Text>
          )}
          {!readOnly && (
            <Button
              variant="default"
              size="xs"
              style={{ alignSelf: "flex-start" }}
              leftSection={<IconPlus size={14} />}
              onClick={() => set("aufteilung", [...draft.aufteilung, { position: null, wert: "" }])}
            >
              Position zuordnen
            </Button>
          )}
        </Stack>
      </Input.Wrapper>

      <Textarea
        label="Notiz"
        autosize
        disabled={readOnly}
        value={draft.notiz}
        onChange={(e) => set("notiz", e.target.value)}
      />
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
      {!isNew && !historic && (
        <Button
          variant="subtle"
          color={invoice.archiviert ? "blue" : "red"}
          onClick={() =>
            archive.mutate({
              name: invoice.archiviert ? "rechnung_wiederherstellen" : "rechnung_archivieren",
              input: { rechnung: invoice.id, erwarteteVersion: invoice.version },
            })
          }
        >
          {invoice.archiviert ? "Wiederherstellen" : "Archivieren"}
        </Button>
      )}
      {archive.error && <Alert color="red">{archive.error.message}</Alert>}
    </Stack>
  );
}
