import type { Statistics } from "@bauplaner/core";
import { Alert, Card, Progress, Stack, Table, Text, Title } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { fetchStatistics } from "../api.ts";
import { formatSize } from "../format.ts";

const number = (value: number) => value.toLocaleString("de-DE");
const size = (bytes: number) => (bytes === 0 ? "–" : formatSize(bytes));

export function StatisticsCard() {
  const statistics = useQuery({ queryKey: ["statistik"], queryFn: fetchStatistics });
  return (
    <Card withBorder component="section" aria-label="Statistik">
      <Stack gap="sm">
        <Title order={3}>Statistik</Title>
        {statistics.error && !statistics.data && <Alert color="red">{statistics.error.message}</Alert>}
        {statistics.data && <Numbers data={statistics.data} />}
      </Stack>
    </Card>
  );
}

function Numbers({ data }: { data: Statistics }) {
  const total = data.speicher.reduce((sum, row) => sum + row.bytes, 0);
  const archived = data.eintraege.some((row) => row.archiviert > 0);
  return (
    <>
      <Table aria-label="Einträge">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Einträge</Table.Th>
            <Table.Th ta="right">Anzahl</Table.Th>
            {archived && <Table.Th ta="right">Archiviert</Table.Th>}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data.eintraege.map((row) => (
            <Table.Tr key={row.bereich}>
              <Table.Td>{row.bereich}</Table.Td>
              <Table.Td ta="right">{number(row.anzahl)}</Table.Td>
              {archived && <Table.Td ta="right">{number(row.archiviert)}</Table.Td>}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="sm" c="dimmed">
        {number(data.aenderungen)} gespeicherte {data.aenderungen === 1 ? "Änderung" : "Änderungen"}
      </Text>
      <Table aria-label="Speichernutzung">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Speicher</Table.Th>
            <Table.Th ta="right">Dateien</Table.Th>
            <Table.Th ta="right">Größe</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data.speicher.map((row) => (
            <Table.Tr key={row.komponente}>
              <Table.Td>
                {row.komponente}
                {/* Anteil am Gesamtbedarf */}
                <Progress size="sm" mt={4} value={total ? (100 * row.bytes) / total : 0} aria-hidden />
              </Table.Td>
              <Table.Td ta="right">{number(row.dateien)}</Table.Td>
              <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}>
                {size(row.bytes)}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
        <Table.Tfoot>
          <Table.Tr>
            <Table.Th>Gesamt</Table.Th>
            <Table.Th ta="right">{number(data.speicher.reduce((sum, row) => sum + row.dateien, 0))}</Table.Th>
            <Table.Th ta="right" style={{ whiteSpace: "nowrap" }}>
              {size(total)}
            </Table.Th>
          </Table.Tr>
        </Table.Tfoot>
      </Table>
    </>
  );
}
