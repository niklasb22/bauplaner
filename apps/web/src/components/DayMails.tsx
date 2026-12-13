import type { DayMail } from "@bauplaner/core";
import { Card, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import { useDocumentLink } from "../documentLink.ts";

/** Die E-Mails eines Tages erscheinen von selbst im Tagebuch. */
export function DayMails({ mails }: { mails: DayMail[] }) {
  const documentLink = useDocumentLink();
  if (mails.length === 0) return null;
  return (
    <>
      <Title order={4}>E-Mails</Title>
      {mails.map((mail) => (
        <Card
          key={mail.dokumentId}
          withBorder
          renderRoot={(props) => <Link {...props} {...documentLink(mail.dokumentId)} />}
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
