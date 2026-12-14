import type { PositionCostDetail, PositionDetail } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Button,
  Group,
  Loader,
  Modal,
  NumberInput,
  Select,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconPlus } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { type FormEvent, lazy, Suspense, useState } from "react";
import { flatten, useCommand, useData, usePositions } from "../api.ts";
import { formatDate, formatMoney, moneyInput } from "../format.ts";
import { ContactSelect } from "./ContactSelect.tsx";
import { type FileRef, PdfButton, PdfField } from "./PdfFile.tsx";

const CostChart = lazy(() => import("./CostChart.tsx"));

/** Schätzung, Prognose, Angebote und Rechnungen einer Position (POS-07). Änderungen wirken sofort. */
export function CostSection({ position, readOnly }: { position: PositionDetail; readOnly: boolean }) {
  const costs = useData<PositionCostDetail>("position_kosten", { position: position.id });
  const [offering, setOffering] = useState(false);
  if (costs.error && !costs.data) return <Alert color="red">{costs.error.message}</Alert>;
  if (!costs.data) return <Loader />;
  const data = costs.data;
  const archive = !readOnly;

  return (
    <Stack gap="xs">
      <Title order={4}>Kosten</Title>
      <Group gap="xl">
        {[
          ["Schätzung", data.schaetzung],
          ["Rechnungen", data.rechnungen],
          ["Prognose", data.prognose],
        ].map(([label, value]) => (
          <div key={label as string}>
            <Text size="xs" c="dimmed">
              {label}
            </Text>
            <Text fw={600}>{formatMoney(value as number | null)}</Text>
          </div>
        ))}
      </Group>
      {data.warnung && (
        <Alert color="orange" title="Kosten prüfen">
          Die Rechnungen liegen deutlich über Schätzung × Fortschritt. Ist der Fortschritt gepflegt? Sonst
          werden Kosten doppelt gezählt.
        </Alert>
      )}
      {data.nichtGezaehlt !== null && (
        <Alert color="yellow">
          Die eigene Schätzung über {formatMoney(data.nichtGezaehlt)} zählt nicht mit, weil es Unterpositionen
          gibt.
        </Alert>
      )}
      {!readOnly && !position.berechnet && <EstimateForm position={position} costs={data} />}

      {data.verlauf.length > 0 && (
        <>
          <Text fw={500}>Verlauf der Schätzung</Text>
          {data.verlauf.length > 1 && (
            <Suspense fallback={<Loader />}>
              <CostChart
                stepped
                data={data.verlauf.map((e) => ({
                  datum: formatDate(e.zeitpunkt),
                  Schätzung: e.betrag ?? 0,
                }))}
                series={["Schätzung"]}
              />
            </Suspense>
          )}
          <Table>
            <Table.Tbody>
              {[...data.verlauf].reverse().map((entry) => (
                <Table.Tr key={entry.zeitpunkt + entry.betrag}>
                  <Table.Td>{formatDate(entry.zeitpunkt)}</Table.Td>
                  <Table.Td>{formatMoney(entry.betrag)}</Table.Td>
                  <Table.Td>
                    {[
                      entry.begruendung,
                      entry.angebot &&
                        `Angebot ${entry.angebot.kontakt} (${formatMoney(entry.angebot.betrag)})`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </>
      )}

      <Text fw={500}>Angebote</Text>
      {data.angebote.length === 0 && (
        <Text size="sm" c="dimmed">
          Keine Angebote.
        </Text>
      )}
      {data.angebote.map((offer) => (
        <Group key={offer.id} justify="space-between" wrap="nowrap">
          <Anchor
            size="sm"
            renderRoot={(props) => <Link {...props} to="/dokumente" search={{ angebot: offer.id }} />}
          >
            {offer.kontakt.name}, {formatDate(offer.datum)}: <b>{formatMoney(offer.betrag)}</b>
            {offer.fassungen.length > 1 && ` (Fassung ${offer.fassungen.length})`}
          </Anchor>
          <Group gap={4} wrap="nowrap">
            <PdfButton file={offer.datei} />
            {archive && <ArchiveOffer id={offer.id} version={offer.version} />}
          </Group>
        </Group>
      ))}
      {!readOnly && (
        <Button
          variant="default"
          size="xs"
          style={{ alignSelf: "flex-start" }}
          leftSection={<IconPlus size={14} />}
          onClick={() => setOffering(true)}
        >
          Angebot erfassen
        </Button>
      )}
      <Modal opened={offering} onClose={() => setOffering(false)} title="Angebot erfassen">
        {offering && <OfferForm positionId={position.id} onDone={() => setOffering(false)} />}
      </Modal>

      <Text fw={500}>Rechnungen</Text>
      {data.rechnungen_liste.length === 0 && (
        <Text size="sm" c="dimmed">
          Keine Rechnungen.
        </Text>
      )}
      {data.rechnungen_liste.map((invoice) => (
        <Anchor
          key={invoice.id}
          size="sm"
          renderRoot={(props) => <Link {...props} to="/kosten" search={{ rechnung: invoice.id }} />}
        >
          {invoice.kontakt.name}: {formatMoney(invoice.betrag)} ({invoice.status})
        </Anchor>
      ))}
    </Stack>
  );
}

function ArchiveOffer({ id, version }: { id: string; version: number }) {
  const run = useCommand();
  return (
    <Button
      size="compact-sm"
      variant="subtle"
      color="red"
      loading={run.isPending}
      onClick={() =>
        run.mutate({ name: "angebot_archivieren", input: { angebot: id, erwarteteVersion: version } })
      }
    >
      Entfernen
    </Button>
  );
}

function EstimateForm({ position, costs }: { position: PositionDetail; costs: PositionCostDetail }) {
  const [amount, setAmount] = useState<number | string>("");
  const [reason, setReason] = useState("");
  const [offer, setOffer] = useState<string | null>(null);
  const save = useCommand(() => {
    setAmount("");
    setReason("");
    setOffer(null);
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      name: "schaetzung_setzen",
      input: {
        position: position.id,
        betrag: Number(amount),
        begruendung: reason || undefined,
        angebot: offer ?? undefined,
      },
    });
  };

  return (
    <Stack component="form" onSubmit={submit} gap="xs">
      <Group align="flex-end" grow>
        <NumberInput label="Neue Schätzung" {...moneyInput} value={amount} onChange={setAmount} />
        {costs.angebote.length > 0 && (
          <Select
            label="Grundlage"
            placeholder="ohne Angebot"
            clearable
            data={costs.angebote.map((o) => ({
              value: o.id,
              label: `${o.kontakt.name}: ${formatMoney(o.betrag)}`,
            }))}
            value={offer}
            onChange={(value) => {
              setOffer(value);
              const chosen = costs.angebote.find((o) => o.id === value);
              if (chosen) setAmount(chosen.betrag);
            }}
          />
        )}
      </Group>
      <TextInput label="Begründung" value={reason} onChange={(e) => setReason(e.target.value)} />
      {save.error && <Alert color="red">{save.error.message}</Alert>}
      <Button
        type="submit"
        variant="light"
        style={{ alignSelf: "flex-end" }}
        loading={save.isPending}
        disabled={amount === ""}
      >
        Schätzung übernehmen
      </Button>
    </Stack>
  );
}

/** Neues Angebot. Ohne `positionId` wird die Position im Formular gewählt. */
export function OfferForm({
  positionId,
  file: initialFile = null,
  onDone,
}: {
  positionId?: string;
  file?: FileRef | null;
  onDone(id: string | undefined): void;
}) {
  const [position, setPosition] = useState<string | null>(positionId ?? null);
  const [contact, setContact] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [amount, setAmount] = useState<number | string>("");
  const [file, setFile] = useState<FileRef | null>(initialFile);
  const [note, setNote] = useState("");
  const positions = usePositions();
  const save = useCommand((result) => onDone(result.id));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Das Formular liegt im Positionsdialog, dessen Formular darf nicht mit abgeschickt werden.
    event.stopPropagation();
    save.mutate({
      name: "angebot_erfassen",
      input: {
        position,
        kontakt: contact,
        datum: date,
        betrag: Number(amount),
        datei: file?.hash,
        notiz: note,
      },
    });
  };

  return (
    <Stack component="form" onSubmit={submit}>
      {!positionId && (
        <Select
          label="Position"
          searchable
          data={flatten(positions.data ?? []).map((p) => ({ value: p.id, label: p.pfad }))}
          value={position}
          onChange={setPosition}
        />
      )}
      <ContactSelect label="Anbieter" value={contact} onChange={setContact} />
      <DateInput
        label="Datum"
        placeholder="TT.MM.JJJJ"
        valueFormat="DD.MM.YYYY"
        value={date}
        onChange={setDate}
      />
      <NumberInput label="Betrag (brutto)" {...moneyInput} value={amount} onChange={setAmount} />
      <PdfField value={file} onChange={setFile} />
      <Textarea label="Notiz" autosize value={note} onChange={(e) => setNote(e.target.value)} />
      {save.error && <Alert color="red">{save.error.message}</Alert>}
      <Button
        type="submit"
        loading={save.isPending}
        disabled={!position || !contact || !date || amount === "" || !file}
        style={{ alignSelf: "flex-end" }}
      >
        Angebot speichern
      </Button>
    </Stack>
  );
}
