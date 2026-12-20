import {
  berlinDate,
  formatCents,
  type LoanBalance,
  type LoanBooking,
  type LoanInfo,
  loanBalance,
} from "@bauplaner/core";
import { Alert, Button, Card, Group, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { useState } from "react";
import { formatDate } from "../format.ts";

export function Metric({ name, value, detail }: { name: string; value: number; detail?: string }) {
  return (
    <Card withBorder padding="sm">
      <Text size="sm" c="dimmed">
        {name}
      </Text>
      <Text fw={700} size="lg">
        {formatCents(value)}
      </Text>
      {detail && (
        <Text size="xs" c="dimmed">
          {detail}
        </Text>
      )}
    </Card>
  );
}

function preview(loan: LoanInfo, today: string) {
  const t = loan.konditionen;
  if (!loan.vertrag)
    return loanBalance(
      {
        ...loan,
        buchungen: [
          { id: "angebot", art: "auszahlung", betrag: t.summe, datum: t.start, geplant: false, notiz: "" },
        ],
      },
      t.bindungBis,
      t.start,
    );
  return loanBalance(loan, t.bindungBis, today);
}

export function LoanPlan({ loan, book }: { loan: LoanInfo; book?: (entry: LoanBooking) => void }) {
  const today = berlinDate();
  const [start, setStart] = useState(0);
  const t = loan.konditionen;
  let plan: LoanBalance;
  try {
    plan = preview(loan, today);
  } catch (error) {
    return (
      <Alert color="orange" title="Vorschau nicht möglich">
        Mit den zusätzlichen Monatsraten ergibt sich ein Konflikt. {(error as Error).message}
      </Alert>
    );
  }
  const rows = plan.monate;
  const first = Math.min(start, Math.max(0, Math.floor((rows.length - 1) / 12) * 12));
  const current = rows.findIndex((r) => r.datum >= today);
  const show = (datum: string, art: LoanBooking["art"], amount: number) =>
    book?.({ datum, art, betrag: amount / 100, geplant: datum > today, notiz: "" });
  return (
    <Stack>
      <Title order={4}>Tilgungsplan bis {formatDate(t.bindungBis)}</Title>
      <Text size="sm" c="dimmed">
        {loan.vertrag
          ? "Gebuchte Werte plus Planung ab heute. Bis zum Tilgungsbeginn fallen nur Zinsen an. Fehlende Monatszahlungen werden ab jetzt zum Monatsende simuliert, offene Zinsen im ersten Monat ausgeglichen. Nicht bestätigte Pläne vor heute bleiben außen vor."
          : "Vergleichsrechnung mit vollständiger Auszahlung am Tag der Zusage und monatlicher Abrechnung."}
      </Text>
      {loan.vertrag && !!plan.abrufbar && (
        <Alert color="yellow">
          Für {formatCents(plan.abrufbar)} fehlt noch eine geplante Auszahlung.{" "}
          {t.tilgungAb ? "" : "Ohne Vollauszahlung beginnt die automatische Tilgung nicht."}
        </Alert>
      )}
      <SimpleGrid cols={{ base: 1, xs: 3 }}>
        <Metric name="Restschuld am Bindungsende" value={plan.rest} />
        <Metric name="Sollzinsen gesamt" value={plan.soll} />
        <Metric name="Bereitstellungszinsen gesamt" value={plan.bereit} />
      </SimpleGrid>
      {book && current >= 0 && (
        <Group>
          {rows[current]!.vorschlag > 0 && (
            <Button
              size="xs"
              variant="light"
              onClick={() =>
                show(
                  rows[current]!.datum,
                  rows[current]!.vorschlagTilgung > 0 ? "rate" : "zinsen",
                  rows[current]!.vorschlag,
                )
              }
            >
              Monatszahlung übernehmen · {formatCents(rows[current]!.vorschlag)}
            </Button>
          )}
          {rows[current]!.bereitVorschlag > 0 && (
            <Button
              size="xs"
              variant="light"
              onClick={() => show(rows[current]!.datum, "bereitstellung", rows[current]!.bereitVorschlag)}
            >
              Bereitstellung übernehmen · {formatCents(rows[current]!.bereitVorschlag)}
            </Button>
          )}
        </Group>
      )}
      <Group justify="space-between" gap="xs">
        <Button size="xs" variant="default" disabled={!first} onClick={() => setStart(first - 12)}>
          Zurück
        </Button>
        <Text size="sm">
          Monat {first + 1}–{Math.min(first + 12, rows.length)} von {rows.length}
        </Text>
        <Button
          size="xs"
          variant="default"
          disabled={first + 12 >= rows.length}
          onClick={() => setStart(first + 12)}
        >
          Weiter
        </Button>
      </Group>
      <Table.ScrollContainer minWidth={790}>
        <Table fz="xs" striped>
          <Table.Thead>
            <Table.Tr>
              {[
                "Stichtag",
                "Auszahlung",
                "Sollzinsen",
                "Bereitstellung",
                "Tilgung¹",
                "Zahlungen²",
                "Restschuld",
              ].map((h, i) => (
                <Table.Th key={h} ta={i ? "right" : "left"}>
                  {h}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.slice(first, first + 12).map((r) => (
              <Table.Tr key={r.datum}>
                <Table.Td>{formatDate(r.datum)}</Table.Td>
                {(["auszahlung", "soll", "bereit", "tilgung", "zahlung", "rest"] as const).map((k) => (
                  <Table.Td key={k} ta="right" style={{ whiteSpace: "nowrap" }}>
                    {formatCents(r[k])}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed">
        ¹ Inklusive Sondertilgung. ² Alle Zahlungen an die Bank inklusive Gebühren. Zinsspalten zeigen die
        angefallenen Kosten. Zinsmethode {t.methode}. Keine Fortschreibung nach der Sollzinsbindung.
      </Text>
    </Stack>
  );
}
