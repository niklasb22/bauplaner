import { type DocumentDetail, type MailEntry, splitQuote } from "@bauplaner/core";
import { Alert, Anchor, Button, Group, Loader, SegmentedControl, Stack, Text, Title } from "@mantine/core";
import { IconPaperclip } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { fetchMail } from "../api.ts";
import { useDocumentLink } from "../documentLink.ts";
import { formatDate, formatSize } from "../format.ts";

export const formatSent = (mail: MailEntry | { gesendet: string | null }) =>
  mail.gesendet
    ? new Date(mail.gesendet).toLocaleString("de-DE", {
        timeZone: "Europe/Berlin",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";

/**
 * Die HTML-Fassung läuft abgeschottet: ohne Skripte und ohne etwas aus dem Netz zu laden, auch keine
 * Zählpixel.
 */
const sandboxed = (html: string) =>
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">${html}`;

export function MailView({ document }: { document: DocumentDetail }) {
  const hash = document.datei.hash;
  const [mode, setMode] = useState("html");
  const [quoted, setQuoted] = useState(false);
  const body = useQuery({ queryKey: ["mail", hash], queryFn: () => fetchMail(hash), staleTime: Infinity });
  const mail = document.mail!;
  const documentLink = useDocumentLink();
  const parts = splitQuote(body.data?.text ?? "");

  return (
    <Stack gap="xs">
      <div>
        <Text fw={600} style={{ overflowWrap: "anywhere" }}>
          {mail.betreff || "(ohne Betreff)"}
        </Text>
        {[
          ["Von", mail.von],
          ["An", mail.an.join(", ")],
          ["Kopie", mail.kopie.join(", ")],
          ["Gesendet", formatSent(mail)],
        ].map(
          ([label, value]) =>
            value && (
              <Text key={label} size="sm" style={{ overflowWrap: "anywhere" }}>
                <Text span c="dimmed" inherit>
                  {label}:{" "}
                </Text>
                {value}
              </Text>
            ),
        )}
        {mail.kontakte.length > 0 && (
          <Group gap="xs">
            <Text size="sm" c="dimmed">
              {mail.kontakte.length === 1 ? "Kontakt:" : "Kontakte:"}
            </Text>
            {mail.kontakte.map((contact) => (
              <Anchor
                key={contact.id}
                size="sm"
                renderRoot={(props) => <Link {...props} to="/kontakte" search={{ kontakt: contact.id }} />}
              >
                {contact.name}
              </Anchor>
            ))}
          </Group>
        )}
      </div>
      {body.error && <Alert color="red">{body.error.message}</Alert>}
      {!body.data && !body.error && <Loader />}
      {body.data?.html && (
        <SegmentedControl
          value={mode}
          onChange={setMode}
          data={[
            { value: "html", label: "Formatiert" },
            { value: "text", label: "Text" },
          ]}
        />
      )}
      {body.data && mode === "html" && body.data.html ? (
        <iframe
          title="E-Mail"
          sandbox=""
          srcDoc={sandboxed(body.data.html)}
          style={{ width: "100%", height: "60vh", border: "1px solid #ddd", background: "white" }}
        />
      ) : (
        body.data && (
          <>
            <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {quoted || !parts.zitat ? body.data.text : parts.neu}
            </Text>
            {parts.zitat && (
              <Button size="compact-sm" variant="subtle" onClick={() => setQuoted(!quoted)}>
                {quoted ? "Zitierten Text ausblenden" : "Zitierten Text anzeigen"}
              </Button>
            )}
          </>
        )
      )}
      {body.data?.anhaenge.map((a) => (
        <Anchor
          key={a.nummer}
          size="sm"
          href={`/api/mails/${hash}/anhang/${a.nummer}`}
          target="_blank"
          rel="noreferrer"
          style={{ overflowWrap: "anywhere" }}
        >
          <IconPaperclip size={14} aria-hidden /> {a.name} ({formatSize(a.groesse)})
        </Anchor>
      ))}
      {document.verlauf.length > 1 && (
        <>
          <Title order={4}>Verlauf ({document.verlauf.length} E-Mails)</Title>
          {document.verlauf.map((entry) =>
            entry.dokumentId === document.id ? (
              <Text key={entry.dokumentId} size="sm" fw={600}>
                {formatDate(entry.datum)} · {entry.von}
              </Text>
            ) : (
              <Anchor
                key={entry.dokumentId}
                size="sm"
                renderRoot={(props) => <Link {...props} {...documentLink(entry.dokumentId)} />}
              >
                {formatDate(entry.datum)} · {entry.von}
              </Anchor>
            ),
          )}
        </>
      )}
    </Stack>
  );
}
