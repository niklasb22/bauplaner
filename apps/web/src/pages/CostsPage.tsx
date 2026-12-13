import type { CostDashboard, CostRow, InvoiceInfo } from "@bauplaner/core";
import {
  Alert,
  Badge,
  Button,
  Card,
  Drawer,
  Group,
  Loader,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { IconAlertTriangle, IconPlus } from "@tabler/icons-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { useContacts, useData, useStand } from "../api.ts";
import { emptyInvoice, InvoiceForm } from "../components/InvoiceForm.tsx";
import { formatDate, formatMoney } from "../format.ts";

const CostChart = lazy(() => import("../components/CostChart.tsx"));

export function CostsPage() {
  const search = useSearch({ strict: false }) as { rechnung?: string; ansicht?: string };
  const navigate = useNavigate();
  const tab = search.ansicht ?? (search.rechnung ? "rechnungen" : "uebersicht");
  const go = (next: { rechnung?: string; ansicht?: string }) =>
    void navigate({ to: "/kosten", search: next });
  const open = (rechnung?: string) => go({ ansicht: "rechnungen", rechnung });

  return (
    <Stack>
      <Title order={2}>Kosten</Title>
      <Tabs value={tab} onChange={(value) => go({ ansicht: value ?? undefined })}>
        <Tabs.List mb="md">
          <Tabs.Tab value="uebersicht">Übersicht</Tabs.Tab>
          <Tabs.Tab value="rechnungen">Rechnungen</Tabs.Tab>
        </Tabs.List>
      </Tabs>
      {tab === "uebersicht" ? <Overview /> : <Invoices selected={search.rechnung ?? null} onSelect={open} />}
    </Stack>
  );
}

function Tile({ label, value, hint }: { label: string; value: number | null; hint?: string }) {
  return (
    <Card withBorder p="sm" aria-label={label} component="section">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fw={700} fz="xl">
        {formatMoney(value)}
      </Text>
      {hint && (
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      )}
    </Card>
  );
}

/** Abweichung absolut und in Prozent, mit Vorzeichen. */
function difference(from: number | null, to: number): string | undefined {
  if (from === null || from === 0) return undefined;
  const delta = to - from;
  const percent = (delta / from) * 100;
  const sign = delta > 0 ? "+" : "";
  return `${sign}${formatMoney(delta)} (${sign}${percent.toLocaleString("de-DE", { maximumFractionDigits: 1 })} %)`;
}

function Overview() {
  const dashboard = useData<CostDashboard>("kosten_dashboard");
  const navigate = useNavigate();
  if (dashboard.error && !dashboard.data) return <Alert color="red">{dashboard.error.message}</Alert>;
  if (!dashboard.data) return <Loader />;
  const { gesamt, positionen, entwicklung, ueberfaellig, ohnePosition } = dashboard.data;
  const openPosition = (id: string) => void navigate({ to: "/positionen", search: { position: id } });

  // Größte Überschreitungen zuerst: Prognose gegen die ursprüngliche Schätzung.
  const deviations = positionen
    .filter((r) => !r.hatKinder && r.urspruenglich !== null && r.prognose !== r.urspruenglich)
    .sort((a, b) => b.prognose - b.urspruenglich! - (a.prognose - a.urspruenglich!))
    .slice(0, 8);

  return (
    <Stack>
      {ueberfaellig.anzahl > 0 && (
        <Alert color="red" icon={<IconAlertTriangle />} title="Überfällige Rechnungen">
          {ueberfaellig.anzahl} offene Rechnung(en) über {formatMoney(ueberfaellig.betrag)} sind überfällig.
        </Alert>
      )}
      <SimpleGrid cols={{ base: 2, sm: 4 }}>
        <Tile label="Bezahlt" value={gesamt.bezahlt} />
        <Tile label="Offen" value={gesamt.offen} hint="liegt vor, nicht bezahlt" />
        <Tile label="Erwartet" value={gesamt.erwartet} hint="noch nicht vorliegend" />
        <Tile
          label="Prognose gesamt"
          value={gesamt.prognose}
          hint={ohnePosition > 0 ? `davon ${formatMoney(ohnePosition)} ohne Position` : undefined}
        />
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        <Tile label="Ursprüngliche Schätzung" value={gesamt.urspruenglich} />
        <Tile
          label="Aktuelle Schätzung"
          value={gesamt.schaetzung}
          hint={gesamt.schaetzung === null ? undefined : difference(gesamt.urspruenglich, gesamt.schaetzung)}
        />
        <Tile
          label="Abweichung der Prognose"
          value={gesamt.urspruenglich === null ? null : gesamt.prognose - gesamt.urspruenglich}
          hint={difference(gesamt.urspruenglich, gesamt.prognose)}
        />
      </SimpleGrid>

      {deviations.length > 0 && (
        <Card withBorder>
          <Title order={4} mb="xs">
            Größte Abweichungen
          </Title>
          <Table>
            <Table.Tbody>
              {deviations.map((row) => (
                <Table.Tr key={row.id}>
                  <Table.Td>{row.pfad}</Table.Td>
                  <Table.Td ta="right">{difference(row.urspruenglich, row.prognose)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}

      <Card withBorder>
        <Title order={4} mb="xs">
          Je Position
        </Title>
        {positionen.length === 0 && <Text c="dimmed">Noch keine Positionen.</Text>}
        <Table horizontalSpacing={4}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Position</Table.Th>
              <Table.Th ta="right">Schätzung</Table.Th>
              <Table.Th ta="right" visibleFrom="sm">
                Rechnungen
              </Table.Th>
              <Table.Th ta="right">Prognose</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {positionen.map((row) => (
              <Row key={row.id} row={row} onOpen={openPosition} />
            ))}
          </Table.Tbody>
        </Table>
      </Card>

      {entwicklung.length > 0 && (
        <Card withBorder>
          <Title order={4} mb="xs">
            Entwicklung
          </Title>
          <Suspense fallback={<Loader />}>
            <CostChart
              stepped
              series={["Schätzung", "Prognose"]}
              data={entwicklung.map((e) => ({
                datum: formatDate(e.datum),
                Schätzung: e.schaetzung,
                Prognose: e.prognose,
              }))}
            />
          </Suspense>
        </Card>
      )}
    </Stack>
  );
}

function Row({ row, onOpen }: { row: CostRow; onOpen(id: string): void }) {
  return (
    <Table.Tr fw={row.hatKinder ? 700 : undefined}>
      <Table.Td pl={8 + row.tiefe * 16}>
        <UnstyledButton onClick={() => onOpen(row.id)} fz="sm" fw="inherit">
          {row.name}
        </UnstyledButton>
        {row.warnung && (
          <Badge ml="xs" color="orange" variant="light" leftSection={<IconAlertTriangle size={10} />}>
            prüfen
          </Badge>
        )}
      </Table.Td>
      <Table.Td ta="right">{formatMoney(row.schaetzung)}</Table.Td>
      <Table.Td ta="right" visibleFrom="sm">
        {formatMoney(row.rechnungen)}
      </Table.Td>
      <Table.Td ta="right">{formatMoney(row.prognose)}</Table.Td>
    </Table.Tr>
  );
}

const STATUS_COLORS = { erwartet: "gray", offen: "blue", bezahlt: "green" } as const;

function Invoices({ selected, onSelect }: { selected: string | null; onSelect(id?: string): void }) {
  const [status, setStatus] = useState<string | null>(null);
  const [contact, setContact] = useState<string | null>(null);
  const [sort, setSort] = useState("faellig");
  const [overdue, setOverdue] = useState(false);
  const readOnly = useStand() !== undefined;
  const contacts = useContacts(true);
  const all = useData<InvoiceInfo[]>("rechnungen_lesen", { mitArchivierten: true });
  const current = all.data?.find((i) => i.id === selected);

  const list = (all.data ?? [])
    .filter(
      (i) =>
        !i.archiviert &&
        (!status || i.status === status) &&
        (!contact || i.kontakt.id === contact) &&
        (!overdue || i.ueberfaellig),
    )
    .sort((a, b) => {
      if (sort === "betrag") return b.betrag - a.betrag;
      if (sort === "kontakt") return a.kontakt.name.localeCompare(b.kontakt.name, "de");
      // Nach Fälligkeit (so liefert es der Server), Bezahltes ist erledigt und steht unten.
      return Number(a.status === "bezahlt") - Number(b.status === "bezahlt");
    });

  return (
    <Stack>
      {!readOnly && (
        <Button
          leftSection={<IconPlus size={16} />}
          style={{ alignSelf: "flex-start" }}
          onClick={() => onSelect("neu")}
        >
          Rechnung erfassen
        </Button>
      )}
      <Group grow>
        <Select
          label="Status"
          placeholder="Alle"
          clearable
          data={["erwartet", "offen", "bezahlt"]}
          value={status}
          onChange={setStatus}
        />
        <Select
          label="Rechnungssteller"
          placeholder="Alle"
          clearable
          searchable
          data={(contacts.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          value={contact}
          onChange={setContact}
        />
        <Select
          label="Sortierung"
          allowDeselect={false}
          data={[
            { value: "faellig", label: "Fälligkeit" },
            { value: "betrag", label: "Betrag" },
            { value: "kontakt", label: "Rechnungssteller" },
          ]}
          value={sort}
          onChange={(value) => setSort(value ?? "faellig")}
        />
      </Group>
      <Switch label="Nur überfällige" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} />
      {all.error && <Alert color="red">{all.error.message}</Alert>}
      {all.data && list.length === 0 && <Text c="dimmed">Keine Rechnungen.</Text>}
      {list.map((invoice) => (
        <Card
          key={invoice.id}
          withBorder
          component="button"
          type="button"
          ta="left"
          onClick={() => onSelect(invoice.id)}
          style={invoice.ueberfaellig ? { borderColor: "var(--mantine-color-red-6)" } : undefined}
        >
          <Group justify="space-between" wrap="nowrap">
            <Text fw={500}>{invoice.kontakt.name}</Text>
            <Text fw={700}>{formatMoney(invoice.betrag)}</Text>
          </Group>
          <Group gap="xs">
            <Badge variant="light" color={STATUS_COLORS[invoice.status]}>
              {invoice.status}
            </Badge>
            {invoice.ueberfaellig && <Badge color="red">überfällig</Badge>}
            <Text size="sm" c="dimmed">
              {[
                invoice.nummer,
                invoice.faellig && `fällig ${formatDate(invoice.faellig)}`,
                invoice.aufteilung.map((a) => a.pfad).join(", ") || "ohne Position",
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </Group>
        </Card>
      ))}
      <Drawer
        opened={selected !== null}
        onClose={() => onSelect(undefined)}
        position="right"
        size="lg"
        title={selected === "neu" ? "Neue Rechnung" : "Rechnung"}
      >
        {selected === "neu" && <InvoiceForm invoice={emptyInvoice} onCreated={onSelect} />}
        {selected && selected !== "neu" && !current && <Loader />}
        {current && <InvoiceForm key={current.id} invoice={current} />}
      </Drawer>
    </Stack>
  );
}
