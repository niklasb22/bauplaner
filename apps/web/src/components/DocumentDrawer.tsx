import type { DiaryHit, DocumentDetail } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Button,
  Drawer,
  Group,
  Loader,
  MultiSelect,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconDownload } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { flatten, useCommand, useContacts, useData, usePositions, useStand } from "../api.ts";
import { formatDate, formatSize } from "../format.ts";
import { changedFields, useDraft } from "../useDraft.ts";
import { ChatView } from "./ChatView.tsx";
import { MailView } from "./MailView.tsx";
import { fileUrl } from "./Markdown.tsx";
import { PdfButton } from "./PdfFile.tsx";
import { SaveBar } from "./SaveBar.tsx";
import { Versions } from "./Versions.tsx";
import { WikiLinks } from "./WikiLinks.tsx";

/** Stellen im Tagebuch, die auf etwas verweisen. */
export function DiaryMentions({ hits }: { hits: DiaryHit[] }) {
  if (hits.length === 0) return null;
  return (
    <>
      <Title order={4}>Erwähnt im Tagebuch</Title>
      {hits.map((hit) => (
        <Anchor
          key={`${hit.datum}-${hit.id ?? "tag"}`}
          size="sm"
          renderRoot={(props) => (
            <Link {...props} to="/tagebuch/$datum" params={{ datum: hit.datum }} search={{ notiz: hit.id }} />
          )}
        >
          {formatDate(hit.datum)} · {hit.titel}
        </Anchor>
      ))}
    </>
  );
}

export function DocumentDrawer({ id, onClose }: { id: string | null; onClose(): void }) {
  return (
    <Drawer opened={id !== null} onClose={onClose} position="right" size="lg" title="Dokument">
      {id && <Existing key={id} id={id} />}
    </Drawer>
  );
}

function Existing({ id }: { id: string }) {
  const document = useData<DocumentDetail>("dokument_lesen", { dokument: id });
  if (document.error && !document.data) return <Alert color="red">{document.error.message}</Alert>;
  if (!document.data) return <Loader />;
  return <Form document={document.data} />;
}

const toDraft = (d: DocumentDetail) => ({
  titel: d.titel,
  datum: d.datum,
  beschreibung: d.beschreibung,
  positionen: d.positionen.map((p) => p.id),
  plan: d.plan,
  // Nur von Hand zugeordnete; leer heißt automatisch nach Name oder Nummer.
  kontakte: d.chat?.vonHand ? d.chat.kontakte.map((c) => c.id) : [],
});

function FileView({ file }: { file: DocumentDetail["datei"] }) {
  return (
    <Stack gap="xs" align="flex-start">
      <Text size="sm" style={{ overflowWrap: "anywhere" }}>
        {file.name} ({formatSize(file.groesse)})
      </Text>
      {file.mimeType === "application/pdf" && <PdfButton file={file} />}
      {file.mimeType.startsWith("image/") && (
        <a href={fileUrl(file.hash)} target="_blank" rel="noreferrer">
          <img src={fileUrl(file.hash, 1200)} alt={file.name} style={{ maxWidth: "100%", maxHeight: 360 }} />
        </a>
      )}
      <Button
        component="a"
        href={fileUrl(file.hash)}
        download={file.name}
        size="compact-sm"
        variant="light"
        leftSection={<IconDownload size={16} />}
      >
        Herunterladen
      </Button>
    </Stack>
  );
}

/** Kontakte eines Chats. Ohne Auswahl gelten die nach Name oder Nummer erkannten. */
function ChatContacts({
  chat,
  value,
  disabled,
  onChange,
}: {
  chat: NonNullable<DocumentDetail["chat"]>;
  value: string[];
  disabled: boolean;
  onChange(value: string[]): void;
}) {
  const contacts = useContacts(true);
  const automatic = chat.vonHand ? "" : chat.kontakte.map((c) => c.name).join(", ");
  return (
    <MultiSelect
      label="Kontakte"
      description={
        automatic
          ? `Ohne Auswahl automatisch: ${automatic}`
          : "Ohne Auswahl werden Kontakte nach Name oder Nummer im Chat erkannt."
      }
      placeholder={value.length ? undefined : automatic || "Kontakt wählen"}
      searchable
      hidePickedOptions
      disabled={disabled}
      data={(contacts.data ?? [])
        .filter((c) => !c.archiviert || value.includes(c.id))
        .map((c) => ({ value: c.id, label: c.name }))}
      value={value}
      onChange={onChange}
    />
  );
}

/** Ein WhatsApp-Chat als Verlauf, darunter Teilnehmer, Zeitraum und die Datei. */
function ChatFile({ document }: { document: DocumentDetail }) {
  const chat = document.chat!;
  return (
    <Stack gap="xs">
      <ChatView messages={document.nachrichten} scroll />
      <Text size="sm" c="dimmed">
        {[
          `${chat.nachrichten} Nachrichten`,
          chat.von && chat.bis && `${formatDate(chat.von)} – ${formatDate(chat.bis)}`,
          chat.exportiert && `exportiert am ${formatDate(chat.exportiert.slice(0, 10))}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {chat.kontakte.length > 0 ? (
        <Group gap="xs">
          <Text size="sm">Kontakt:</Text>
          {chat.kontakte.map((c) => (
            <Anchor
              key={c.id}
              size="sm"
              renderRoot={(props) => <Link {...props} to="/kontakte" search={{ kontakt: c.id }} />}
            >
              {c.name}
            </Anchor>
          ))}
        </Group>
      ) : (
        <Text size="sm" c="dimmed">
          Kein Kontakt zugeordnet. Unten unter „Kontakte“ einen wählen; sonst gehört der Chat zu einem
          Kontakt, der „{chat.name}“ heißt oder ihn als Ansprechpartner hat.
        </Text>
      )}
      <Button
        component="a"
        href={fileUrl(document.datei.hash)}
        download={document.datei.name}
        size="compact-sm"
        variant="light"
        style={{ alignSelf: "flex-start" }}
        leftSection={<IconDownload size={16} />}
      >
        Export herunterladen
      </Button>
    </Stack>
  );
}

function Form({ document }: { document: DocumentDetail }) {
  const historic = useStand() !== undefined;
  const readOnly = historic || document.archiviert;
  const positions = usePositions(true);
  const form = useDraft(document, (d) => d.version, toDraft);
  const save = useCommand((result) => form.accept(result.geaendert));
  const archive = useCommand();
  const { draft, set } = form;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      name: "dokument_aendern",
      input: {
        dokument: document.id,
        erwarteteVersion: form.version,
        ...changedFields(draft, toDraft(form.base)),
      },
    });
  };

  return (
    <Stack>
      {document.archiviert && <Alert>Dieses Dokument ist archiviert.</Alert>}
      {document.mail && <MailView document={document} />}
      {document.chat ? <ChatFile document={document} /> : <FileView file={document.datei} />}
      <Stack component="form" onSubmit={submit}>
        <TextInput
          label="Titel"
          required
          disabled={readOnly}
          value={draft.titel}
          onChange={(e) => set("titel", e.target.value)}
        />
        <DateInput
          label="Datum"
          valueFormat="DD.MM.YYYY"
          disabled={readOnly}
          value={draft.datum}
          onChange={(value) => value && set("datum", value)}
        />
        <MultiSelect
          label="Positionen"
          searchable
          hidePickedOptions
          disabled={readOnly}
          data={flatten(positions.data ?? [])
            .filter((p) => !p.archiviert || draft.positionen.includes(p.id))
            .map((p) => ({ value: p.id, label: p.pfad }))}
          value={draft.positionen}
          onChange={(value) => set("positionen", value)}
        />
        {document.chat && (
          <ChatContacts
            chat={document.chat}
            value={draft.kontakte}
            disabled={readOnly}
            onChange={(value) => set("kontakte", value)}
          />
        )}
        <Switch
          display={document.chat ? "none" : undefined}
          label="Plan mit Fassungen"
          disabled={readOnly || (document.plan && document.fassungen.length > 1)}
          checked={draft.plan}
          onChange={(e) => set("plan", e.target.checked)}
        />
        <Textarea
          label="Beschreibung"
          autosize
          minRows={2}
          disabled={readOnly}
          value={draft.beschreibung}
          onChange={(e) => set("beschreibung", e.target.value)}
        />
        {!readOnly && (
          <SaveBar
            dirty={form.dirty}
            pending={save.isPending}
            error={save.error}
            onDiscard={() => {
              form.reset();
              save.reset();
            }}
          />
        )}
      </Stack>
      {(document.plan || document.chat) && (
        <Versions
          owner={{ art: document.chat ? "chat" : "plan", id: document.id, version: document.version }}
          versions={document.fassungen}
          readOnly={readOnly}
        />
      )}
      <WikiLinks pages={document.wissen} />
      <DiaryMentions hits={document.erwaehnungen} />
      {!historic && (
        <Button
          variant="subtle"
          color={document.archiviert ? "blue" : "red"}
          loading={archive.isPending}
          onClick={() =>
            archive.mutate({
              name: document.archiviert ? "dokument_wiederherstellen" : "dokument_archivieren",
              input: { dokument: document.id, erwarteteVersion: document.version },
            })
          }
        >
          {document.archiviert ? "Wiederherstellen" : "Archivieren"}
        </Button>
      )}
      {archive.error && <Alert color="red">{archive.error.message}</Alert>}
    </Stack>
  );
}
