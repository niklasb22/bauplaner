import type { DocumentInfo } from "@bauplaner/core";
import { Anchor, Divider, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import { useData } from "../api.ts";
import { formatDate } from "../format.ts";

/** Die Dokumente, die einer Position zugeordnet sind. */
export function PositionDocuments({ position }: { position: string }) {
  const documents = useData<DocumentInfo[]>("dokumente_lesen", { position });
  if (!documents.data?.length) return null;
  return (
    <>
      <Divider />
      <Title order={4}>Dokumente</Title>
      {documents.data.map((d) => (
        <Anchor
          key={d.id}
          size="sm"
          renderRoot={(props) => <Link {...props} to="/dokumente" search={{ dokument: d.id }} />}
        >
          {formatDate(d.fassungen.at(-1)?.datum ?? d.datum)} · {d.titel}
          {d.plan && ` (Plan, Fassung ${d.fassungen.length})`}
        </Anchor>
      ))}
    </>
  );
}
