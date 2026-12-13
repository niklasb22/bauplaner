import type { DayMail } from "@bauplaner/core";
import { Card, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";

/** Die E-Mails eines Tages erscheinen von selbst im Tagebuch. */
export function DayMails({ mails }: { mails: DayMail[] }) {
  if (mails.length === 0) return null;
  return (
    <>
      <Title order={4}>E-Mails</Title>
      {mails.map((mail) => (
        <Card
          key={mail.dokumentId}
          withBorder
          renderRoot={(props) => <Link {...props} to="/dokumente" search={{ dokument: mail.dokumentId }} />}
        >
          <Text fw={500} style={{ overflowWrap: "anywhere" }}>
            {mail.betreff}
          </Text>
          <Text size="sm" c="dimmed">
            {mail.von}
          </Text>
        </Card>
      ))}
    </>
  );
}
