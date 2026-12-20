import {
  addMonths,
  berlinDate,
  formatCents,
  initialRate,
  type LoanBooking,
  type LoanEntry,
  type LoanInfo,
  loanBalance,
  loanKinds,
  toCents,
} from "@bauplaner/core";
import {
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  Modal,
  Progress,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  Title,
} from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useCommand, useData, useStand } from "../api.ts";
import { BookingForm, TermsForm } from "../components/LoanForms.tsx";
import { LoanPlan, Metric } from "../components/LoanPlan.tsx";
import { formatDate, formatMoney } from "../format.ts";

const percent = (value: number | null) =>
  value === null ? "–" : value.toLocaleString("de", { maximumFractionDigits: 4 }) + " %";
const nameOf = (l: LoanInfo) => [l.konditionen.bank, l.konditionen.bezeichnung].filter(Boolean).join(" · ");
type Action =
  | { kind: "new" }
  | { kind: "edit" | "sign" | "archive"; loan: LoanInfo }
  | { kind: "book"; loan: LoanInfo; entry: LoanBooking; replace?: string }
  | { kind: "cancel"; loan: LoanInfo; entry: LoanEntry };

function Compare({ loans, select }: { loans: LoanInfo[]; select: (id: string) => void }) {
  const [delay, setDelay] = useState(0);
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={4}>Angebotsvergleich</Title>
        <Group gap={4}>
          {[0, 6, 12].map((m) => (
            <Button size="xs" key={m} variant={m === delay ? "filled" : "light"} onClick={() => setDelay(m)}>
              {m ? "Nach " + m + " Monaten" : "Sofort"}
            </Button>
          ))}
        </Group>
      </Group>
      <Text size="sm" c="dimmed">
        Szenario für den Vergleich: Vollauszahlung zum gewählten Zeitpunkt nach Zusage. Berechnung mit dem
        Sollzins, ohne Gebühren oder Sondertilgung. Unterschiedliche Summen und Bindungszeiten beachten.
      </Text>
      <Table.ScrollContainer minWidth={815}>
        <Table highlightOnHover fz="sm">
          <Table.Thead>
            <Table.Tr>
              {["Angebot", "Darlehen", "Soll / effektiv", "Rate", "Bindung bis", "Zinsen¹", "Restschuld"].map(
                (h, i) => (
                  <Table.Th ta={i ? "right" : "left"} key={h}>
                    {h}
                  </Table.Th>
                ),
              )}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {loans.map((l) => {
              const t = l.konditionen;
              const date = addMonths(t.start, delay);
              const plan =
                date <= t.bindungBis
                  ? loanBalance(
                      {
                        ...l,
                        buchungen: [
                          {
                            id: "auszahlung",
                            datum: date,
                            art: "auszahlung",
                            betrag: t.summe,
                            geplant: false,
                            notiz: "",
                          },
                        ],
                      },
                      t.bindungBis,
                      t.start,
                    )
                  : null;
              return (
                <Table.Tr key={l.id}>
                  <Table.Td>
                    <Button variant="subtle" size="compact-sm" onClick={() => select(l.id)}>
                      {nameOf(l)}
                    </Button>
                  </Table.Td>
                  {[
                    formatMoney(t.summe),
                    percent(t.sollzins) + " / " + percent(t.effektivzins),
                    formatMoney(t.rate),
                    formatDate(t.bindungBis),
                    plan ? formatCents(plan.soll + plan.bereit) : "–",
                    plan ? formatCents(plan.rest) : "–",
                  ].map((v, i) => (
                    <Table.Td ta="right" key={i}>
                      {v}
                    </Table.Td>
                  ))}
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed">
        ¹ Soll- und Bereitstellungszinsen bis zum jeweiligen Bindungsende. Ein Strich bedeutet, dass die
        Auszahlung erst nach der Bindung läge.
      </Text>
    </Stack>
  );
}

function Details({
  loan,
  act,
  locked,
  readOnly,
}: {
  loan: LoanInfo;
  act: (a: Action) => void;
  locked: boolean;
  readOnly: boolean;
}) {
  const t = loan.konditionen;
  const today = berlinDate();
  const b = loanBalance(loan, today);
  const writable = !readOnly && !loan.archiviert;
  const book = (entry: LoanBooking, replace?: string) => act({ kind: "book", loan, entry, replace });
  const startBooking = (art: LoanBooking["art"]) => {
    const datum = today < t.start ? t.start : today > t.bindungBis ? t.bindungBis : today;
    book({ art, datum, betrag: art === "rate" ? t.rate : 0, geplant: datum > today, notiz: "" });
  };
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={3}>{nameOf(loan)}</Title>
        <Group gap="xs">
          {writable && !loan.vertrag && !locked && (
            <Button onClick={() => act({ kind: "sign", loan })}>Als Vertrag übernehmen</Button>
          )}
          {writable && (
            <Button variant="light" onClick={() => act({ kind: "edit", loan })}>
              Konditionen bearbeiten
            </Button>
          )}
          {!readOnly && (
            <Button
              variant="subtle"
              disabled={loan.archiviert && loan.vertrag && locked}
              onClick={() => act({ kind: "archive", loan })}
            >
              {loan.archiviert ? "Wiederherstellen" : "Archivieren"}
            </Button>
          )}
        </Group>
      </Group>
      {loan.vertrag && (
        <>
          <Card withBorder>
            <Group justify="space-between">
              <Text fw={600}>
                Ausgezahlt · {formatCents(b.abgerufen)} von {formatMoney(t.summe)}
              </Text>
              <Text size="sm">{formatCents(b.abrufbar)} abrufbar</Text>
            </Group>
            <Progress my="sm" size="lg" value={(100 * b.abgerufen) / toCents(t.summe)} />
            <Text size="xs" c="dimmed">
              Ist-Stand bis {formatDate(today < t.bindungBis ? today : t.bindungBis)} · bestätigte Buchungen
              und aufgelaufene Zinsen
            </Text>
          </Card>
          <SimpleGrid cols={{ base: 1, xs: 3 }}>
            <Metric
              name="Restschuld"
              value={b.rest}
              detail={formatCents(b.abgerufen - b.rest) + " getilgt"}
            />
            <Metric name="Sollzinsen" value={b.soll} detail={formatCents(b.sollOffen) + " noch offen"} />
            <Metric
              name="Bereitstellungszinsen"
              value={b.bereit}
              detail={formatCents(b.bereitOffen) + " noch offen"}
            />
          </SimpleGrid>
          <Text size="sm">
            An die Bank gezahlt: {formatCents(b.gezahlt)} · davon Sondertilgungen {formatCents(b.sonder)} und
            Gebühren {formatCents(b.gebuehren)}
          </Text>
          {today > t.bindungBis && (
            <Alert color="orange">Die Zinsbindung ist abgelaufen. Der Stand endet mit der Zinsbindung.</Alert>
          )}
          {writable && (
            <Group gap="xs">
              {(["auszahlung", "rate", "sondertilgung", "zinsen"] as const).map((art) => (
                <Button
                  key={art}
                  variant={art === "auszahlung" ? "filled" : "light"}
                  onClick={() => startBooking(art)}
                >
                  {art === "zinsen" ? "Zinsen / Gebühren" : loanKinds[art]}
                </Button>
              ))}
            </Group>
          )}
        </>
      )}
      <Tabs defaultValue={loan.vertrag ? "buchungen" : "daten"}>
        <Tabs.List>
          {loan.vertrag && <Tabs.Tab value="buchungen">Buchungen</Tabs.Tab>}
          <Tabs.Tab value="daten">Konditionen</Tabs.Tab>
          <Tabs.Tab value="plan">Tilgungsplan</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="daten" pt="md">
          <SimpleGrid cols={{ base: 2, sm: 3 }}>
            {Object.entries({
              Darlehenssumme: formatMoney(t.summe),
              "Sollzins p. a.": percent(t.sollzins),
              "Effektivzins p. a.": percent(t.effektivzins),
              Monatsrate: formatMoney(t.rate),
              "Anfangstilgung p. a.": percent(initialRate(t)),
              Zinsmethode: t.methode,
              Zusage: formatDate(t.start),
              "Zinsbindung bis": formatDate(t.bindungBis),
              Tilgungsbeginn: t.tilgungAb ? formatDate(t.tilgungAb).slice(3) : "Nach Vollauszahlung",
              "Bereitstellung pro Monat": percent(t.bereitZins),
              "Bereitstellung ab": t.bereitAb ? formatDate(t.bereitAb) : "–",
              "Sondertilgung pro Jahr":
                t.sonderProzent === null
                  ? "Ohne Grenze"
                  : percent(t.sonderProzent) + " · " + formatMoney((t.summe * t.sonderProzent) / 100),
              "Minimum Sondertilgung": formatMoney(t.sonderMinimum),
              "Sondertilgung ab": t.sonderNachVollauszahlung ? "Monat nach Vollauszahlung" : "Vertragsbeginn",
            }).map(([label, value]) => (
              <div key={label}>
                <Text size="xs" c="dimmed">
                  {label}
                </Text>
                <Text fw={500}>{value}</Text>
              </div>
            ))}
          </SimpleGrid>
          <Text mt="md" style={{ whiteSpace: "pre-wrap" }}>
            {t.notiz}
          </Text>
        </Tabs.Panel>
        <Tabs.Panel value="plan" pt="md">
          <LoanPlan loan={loan} book={writable ? book : undefined} />
        </Tabs.Panel>
        {loan.vertrag && (
          <Tabs.Panel value="buchungen" pt="md">
            <Stack gap="xs">
              {!loan.buchungen.length && (
                <Text c="dimmed">
                  Noch keine Buchungen. Erfasse die erste Auszahlung oder plane einen Teilabruf.
                </Text>
              )}
              {[...loan.buchungen]
                .reverse()
                .sort((a, b) => b.datum.localeCompare(a.datum))
                .map((e) => {
                  const split = b.anteile[e.id];
                  return (
                    <Card withBorder key={e.id} padding="sm">
                      <Group justify="space-between">
                        <Group gap="xs">
                          <Text fw={600}>{loanKinds[e.art]}</Text>
                          <Text size="sm">{formatDate(e.datum)}</Text>
                          {e.geplant && (
                            <Badge color={e.datum < today ? "orange" : "blue"}>
                              {e.datum < today ? "Unbestätigt" : "Geplant"}
                            </Badge>
                          )}
                        </Group>
                        <Text fw={600}>{formatMoney(e.betrag)}</Text>
                      </Group>
                      {split && e.art === "rate" && (
                        <Text size="sm">
                          Sollzinsen {formatCents(split.zins)} · Tilgung {formatCents(split.tilgung)} · Rest{" "}
                          {formatCents(split.rest)}
                        </Text>
                      )}
                      {e.notiz && <Text size="sm">{e.notiz}</Text>}
                      {writable && (
                        <Group gap="xs" mt="xs">
                          {e.geplant && e.datum <= today && (
                            <Button size="compact-sm" onClick={() => book({ ...e, geplant: false }, e.id)}>
                              Bestätigen
                            </Button>
                          )}
                          <Button size="compact-sm" variant="subtle" onClick={() => book(e, e.id)}>
                            Bearbeiten
                          </Button>
                          <Button
                            size="compact-sm"
                            variant="subtle"
                            color="red"
                            onClick={() => act({ kind: "cancel", loan, entry: e })}
                          >
                            Stornieren
                          </Button>
                        </Group>
                      )}
                    </Card>
                  );
                })}
            </Stack>
          </Tabs.Panel>
        )}
      </Tabs>
    </Stack>
  );
}

export function LoansPage() {
  const readOnly = useStand() !== undefined;
  const data = useData<LoanInfo[]>("kredite_lesen", { mitArchivierten: true });
  const [selected, select] = useState<string | null>(null);
  const [archived, showArchived] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const client = useQueryClient();
  const cmd = useCommand((result) => {
    setAction(null);
    if (result.id) select(result.id);
    void client.invalidateQueries({ queryKey: ["kredite_lesen"] });
  });
  function act(a: Action) {
    cmd.reset();
    setAction(a);
  }
  const loans = data.data ?? [];
  const active = loans.find((l) => l.vertrag && !l.archiviert);
  const offers = loans.filter((l) => !l.vertrag && !l.archiviert);
  const visible = loans.filter((l) => archived || !l.archiviert);
  const current = visible.find((l) => l.id === selected) ?? active ?? visible[0];
  const send = (name: string, input: object = {}) => {
    if (!action || readOnly) return;
    const ref =
      action.kind === "new" ? {} : { kredit: action.loan.id, erwarteteVersion: action.loan.version };
    cmd.mutate({ name, input: { ...ref, ...input } });
  };
  const titles = {
    new: "Kreditangebot anlegen",
    edit: "Konditionen bearbeiten",
    sign: "Vertrag erfassen",
    archive: "Archivstatus ändern",
    book: "Kreditbuchung",
    cancel: "Buchung stornieren",
  };
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Kredite</Title>
        {!readOnly && (
          <Button leftSection={<IconPlus size={16} />} onClick={() => act({ kind: "new" })}>
            Angebot anlegen
          </Button>
        )}
      </Group>
      {data.error && <Alert color="red">{data.error.message}</Alert>}
      {data.isLoading && <Loader />}
      {data.data && !visible.length && (
        <Card withBorder>
          <Title order={4}>Finanzierung planen</Title>
          <Text c="dimmed" size="sm">
            Lege die Angebote deiner Banken an. Vergleiche Zinsen und Restschuld und übernimm das
            abgeschlossene Angebot als Vertrag.
          </Text>
        </Card>
      )}
      {active && (
        <Button variant={current === active ? "filled" : "light"} onClick={() => select(active.id)}>
          Aktiver Vertrag · {nameOf(active)}
        </Button>
      )}
      {offers.length > 1 && <Compare loans={offers} select={select} />}
      {loans.some((l) => l.archiviert) && (
        <Switch
          label="Archivierte anzeigen"
          checked={archived}
          onChange={(e) => showArchived(e.currentTarget.checked)}
        />
      )}
      <Group gap="xs">
        {visible
          .filter((l) => l !== active)
          .map((l) => (
            <Button
              size="xs"
              variant={current === l ? "filled" : "default"}
              key={l.id}
              onClick={() => select(l.id)}
            >
              {l.archiviert ? "Archiv" : "Angebot"} · {nameOf(l)}
            </Button>
          ))}
      </Group>
      {current && (
        <>
          <Divider />
          <Details
            key={current.id + current.vertrag}
            loan={current}
            act={act}
            locked={!!active}
            readOnly={readOnly}
          />
        </>
      )}
      <Text c="dimmed" size="xs">
        Planungsrechnung ohne Bankanbindung. Keine Zahlungen oder Vertragsabschlüsse bei der Bank. Maßgeblich
        sind der Vertrag und die Abrechnung deiner Bank.
      </Text>
      <Modal
        size="lg"
        opened={!!action && !readOnly}
        onClose={() => !cmd.isPending && setAction(null)}
        title={action && titles[action.kind]}
      >
        {action && (
          <Stack>
            {(action.kind === "new" || action.kind === "edit") && (
              <>
                {action.kind === "edit" && action.loan.vertrag && (
                  <Alert color="orange">Eine Korrektur berechnet den gesamten Vertrag ab Zusage neu.</Alert>
                )}
                <TermsForm
                  initial={action.kind === "edit" ? action.loan.konditionen : undefined}
                  pending={cmd.isPending}
                  save={(konditionen) =>
                    send(action.kind === "new" ? "kreditangebot_anlegen" : "kredit_aendern", { konditionen })
                  }
                />
              </>
            )}
            {action.kind === "sign" && (
              <>
                <Text>
                  Ist der Vertrag bei {nameOf(action.loan)} über {formatMoney(action.loan.konditionen.summe)}{" "}
                  abgeschlossen? Die übrigen Angebote bleiben erhalten.
                </Text>
                <Button loading={cmd.isPending} onClick={() => send("kredit_abschliessen")}>
                  Vertrag bestätigen
                </Button>
              </>
            )}
            {action.kind === "archive" && (
              <>
                <Text>
                  {nameOf(action.loan)} {action.loan.archiviert ? "wiederherstellen" : "archivieren"}? Alle
                  Buchungen bleiben erhalten.
                </Text>
                <Button
                  loading={cmd.isPending}
                  onClick={() => send("kredit_archivieren", { archiviert: !action.loan.archiviert })}
                >
                  Bestätigen
                </Button>
              </>
            )}
            {action.kind === "book" && (
              <BookingForm
                initial={action.entry}
                loan={action.loan}
                pending={cmd.isPending}
                save={(buchung) => send("kredit_buchen", { buchung, ersetzt: action.replace })}
              />
            )}
            {action.kind === "cancel" && (
              <>
                <Text>
                  {loanKinds[action.entry.art]} vom {formatDate(action.entry.datum)} über{" "}
                  {formatMoney(action.entry.betrag)} stornieren? Spätere Buchungen werden neu berechnet.
                </Text>
                <Button
                  loading={cmd.isPending}
                  color="red"
                  onClick={() => send("kredit_stornieren", { buchung: action.entry.id })}
                >
                  Storno bestätigen
                </Button>
              </>
            )}
            {cmd.error && <Alert color="red">{cmd.error.message}</Alert>}
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
