import type { Warning } from "@bauplaner/core";
import { Alert, Anchor, Button, Card, Stack, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import { useCommand, useData, useStand } from "../api.ts";
import { useDocumentLink } from "../documentLink.ts";
import { formatDate } from "../format.ts";

/** Was im Datenbestand nachgepflegt werden sollte. */
export function WarningsCard() {
  const warnings = useData<Warning[]>("warnungen_lesen", {});
  return (
    <Card withBorder component="section" aria-label="Warnungen">
      <Stack gap="sm">
        <Title order={3}>Warnungen</Title>
        {warnings.error && !warnings.data && <Alert color="red">{warnings.error.message}</Alert>}
        {warnings.data?.length === 0 && <Text c="dimmed">Alles in Ordnung.</Text>}
        {warnings.data?.map((warning) => (
          <Entry key={warning.adresse} warning={warning} />
        ))}
      </Stack>
    </Card>
  );
}

function Entry({ warning }: { warning: Warning }) {
  const readOnly = useStand() !== undefined;
  const documentLink = useDocumentLink();
  const create = useCommand();
  return (
    <Alert color="yellow" title="E-Mail-Adresse ohne Kontakt">
      <Stack gap={4} align="flex-start">
        <Text size="sm" style={{ overflowWrap: "anywhere" }}>
          {warning.name ? `${warning.name} <${warning.adresse}>` : warning.adresse}
        </Text>
        {warning.mails.slice(0, 3).map((mail) => (
          <Anchor
            key={mail.dokumentId}
            size="sm"
            style={{ overflowWrap: "anywhere" }}
            renderRoot={(props) => <Link {...props} {...documentLink(mail.dokumentId)} />}
          >
            {formatDate(mail.datum)} · {mail.titel}
          </Anchor>
        ))}
        {warning.mails.length > 3 && <Text size="sm">und {warning.mails.length - 3} weitere E-Mails</Text>}
        {!readOnly && (
          <Button
            size="compact-sm"
            variant="default"
            loading={create.isPending}
            onClick={() =>
              create.mutate({
                name: "kontakt_anlegen",
                input: { name: warning.name || warning.adresse, email: warning.adresse },
              })
            }
          >
            Als Kontakt anlegen
          </Button>
        )}
        {create.error && <Text size="sm">{create.error.message}</Text>}
      </Stack>
    </Alert>
  );
}
