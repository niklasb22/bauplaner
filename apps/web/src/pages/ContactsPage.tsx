import type { ContactDetail, ContactInfo } from "@bauplaner/core";
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Checkbox,
  Drawer,
  Group,
  Loader,
  Modal,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { IconArrowMerge, IconPlus, IconX } from "@tabler/icons-react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { useCommand, useContacts, useData, useStand } from "../api.ts";
import { chatDayAnchor } from "../components/ChatView.tsx";
import { ContactLinks } from "../components/ContactLinks.tsx";
import { DocumentDrawer } from "../components/DocumentDrawer.tsx";
import { LinkedTasks } from "../components/LinkedTasks.tsx";
import { PdfButton } from "../components/PdfFile.tsx";
import { SaveBar } from "../components/SaveBar.tsx";
import { InPlace, useDocumentLink } from "../documentLink.ts";
import { formatDate, formatMoney } from "../format.ts";
import { changedFields, useDraft } from "../useDraft.ts";

const toDraft = (c: ContactInfo) => ({
  name: c.name,
  ansprechpartner: c.ansprechpartner,
  telefon: c.telefon,
  email: c.email,
  notiz: c.notiz,
  bauherr: c.bauherr,
});

const EMPTY: ContactInfo = {
  id: "",
  name: "",
  ansprechpartner: "",
  telefon: [],
  email: [],
  notiz: "",
  bauherr: false,
  archiviert: false,
  version: 0,
};

export function ContactsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  // "" = neuer Kontakt, null = geschlossen
  // Über die Adresse lässt sich ein Kontakt direkt öffnen.
  const linked = useSearch({ strict: false }).kontakt ?? null;
  const [selected, setSelected] = useState<string | null>(linked);
  // Etwa aus der Suche: Ein anderer Kontakt in der Adresse öffnet diesen.
  useEffect(() => {
    if (linked) setSelected(linked);
  }, [linked]);
  const contacts = useContacts(showArchived);
  const readOnly = useStand() !== undefined;
  const document = useSearch({ strict: false }).dokument ?? null;
  const navigate = useNavigate();
  const text = search.toLocaleLowerCase("de");
  const visible = (contacts.data ?? []).filter((c) =>
    [c.name, c.ansprechpartner, ...c.telefon, ...c.email].join(" ").toLocaleLowerCase("de").includes(text),
  );

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Kontakte</Title>
        {!readOnly && (
          <Button leftSection={<IconPlus size={16} />} onClick={() => setSelected("")}>
            Neuer Kontakt
          </Button>
        )}
      </Group>
      <TextInput
        placeholder="Suchen"
        aria-label="Suchen"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <Switch
        label="Archivierte anzeigen"
        checked={showArchived}
        onChange={(e) => setShowArchived(e.target.checked)}
      />
      {contacts.error && <Alert color="red">{contacts.error.message}</Alert>}
      {contacts.data && visible.length === 0 && <Text c="dimmed">Keine Kontakte.</Text>}
      {visible.map((c) => (
        // Die Links liegen neben der Schaltfläche, nicht darin: Verschachtelt wären sie nicht bedienbar.
        <Card key={c.id} withBorder>
          <UnstyledButton onClick={() => setSelected(c.id)}>
            <Text fw={500}>
              {c.name}
              {c.archiviert && " (archiviert)"}
              {c.bauherr && (
                <Badge variant="light" ml="xs">
                  Bauherr
                </Badge>
              )}
            </Text>
            <Text size="sm" c="dimmed">
              {c.ansprechpartner}
            </Text>
          </UnstyledButton>
          <ContactLinks telefon={c.telefon} email={c.email} />
        </Card>
      ))}
      <Drawer
        opened={selected !== null}
        onClose={() => setSelected(null)}
        position="right"
        title={selected ? "Kontakt" : "Neuer Kontakt"}
      >
        {selected === "" && <Form contact={EMPTY} onCreated={setSelected} />}
        {selected && (
          <InPlace value={{ kontakt: selected }}>
            <Existing key={selected} id={selected} />
          </InPlace>
        )}
      </Drawer>
      {/* Liegt über dem Kontakt und führt beim Schließen dorthin zurück. */}
      <InPlace value={selected ? { kontakt: selected } : null}>
        <DocumentDrawer
          id={document}
          onClose={() => void navigate({ to: "/kontakte", search: { kontakt: selected || undefined } })}
        />
      </InPlace>
    </Stack>
  );
}

function Existing({ id }: { id: string }) {
  const contact = useData<ContactDetail>("kontakt_lesen", { kontakt: id });
  if (contact.error && !contact.data) return <Alert color="red">{contact.error.message}</Alert>;
  if (!contact.data) return <Loader />;
  return (
    <Stack>
      <ContactLinks telefon={contact.data.telefon} email={contact.data.email} />
      <Form contact={contact.data} />
      <Title order={4}>Positionen</Title>
      {contact.data.positionen.length === 0 && <Text c="dimmed">Keine Positionen zugeordnet.</Text>}
      {contact.data.positionen.map((p) => (
        <Text key={p.id} size="sm">
          {p.pfad}
        </Text>
      ))}
      <LinkedTasks tasks={contact.data.aufgaben} owner={{ kontakt: contact.data.id }} />
      {contact.data.rechnungen.length > 0 && (
        <>
          <Title order={4}>Rechnungen ({formatMoney(contact.data.rechnungssumme)})</Title>
          {contact.data.rechnungen.map((r) => (
            <Anchor
              key={r.id}
              size="sm"
              renderRoot={(props) => <Link {...props} to="/kosten" search={{ rechnung: r.id }} />}
            >
              {[r.nummer, formatMoney(r.betrag), r.status].filter(Boolean).join(" · ")}
            </Anchor>
          ))}
        </>
      )}
      {contact.data.angebote.length > 0 && <Title order={4}>Angebote</Title>}
      {contact.data.angebote.map((o) => (
        <Group key={o.id} gap="xs">
          <Text size="sm">
            {o.pfad}: {formatMoney(o.betrag)}
          </Text>
          <PdfButton file={o.datei} />
        </Group>
      ))}
      <Timeline events={contact.data.verlauf} />
      {!contact.data.archiviert && <Merge contact={contact.data} />}
    </Stack>
  );
}

/** Ein doppelt angelegter Kontakt geht im geöffneten auf. */
function Merge({ contact }: { contact: ContactInfo }) {
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState<string | null>(null);
  const contacts = useContacts(true);
  const merge = useCommand(() => setOpen(false));
  if (useStand() !== undefined) return null;
  const options = (contacts.data ?? [])
    .filter((c) => c.id !== contact.id)
    .map((c) => ({ value: c.id, label: `${c.name}${c.archiviert ? " (archiviert)" : ""}` }));
  const name = options.find((o) => o.value === other)?.label;
  const close = () => {
    setOpen(false);
    setOther(null);
    merge.reset();
  };

  return (
    <>
      <Button variant="subtle" leftSection={<IconArrowMerge size={16} />} onClick={() => setOpen(true)}>
        Mit anderem Kontakt zusammenführen
      </Button>
      <Modal opened={open} onClose={close} title="Kontakte zusammenführen">
        <Stack>
          <Select
            label={`Kontakt, der in „${contact.name}“ aufgeht`}
            placeholder="Kontakt wählen"
            data={options}
            value={other}
            onChange={setOther}
            searchable
            // Der Fokus gehört gleich ins Suchfeld. Sonst springt er nach dem Einblenden auf das Kreuz,
            // und was schon getippt war, ist wieder weg.
            data-autofocus
          />
          {name && (
            <Text size="sm">
              „{name}“ wird aufgelöst. Seine Telefonnummern, E-Mail-Adressen und Notiz kommen zu „
              {contact.name}“, seine Positionen, Aufgaben, Angebote, Rechnungen und Gesprächsnotizen zeigen
              danach auf „{contact.name}“. Das lässt sich nicht rückgängig machen.
            </Text>
          )}
          {merge.error && <Alert color="red">{merge.error.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Abbrechen
            </Button>
            <Button
              color="red"
              disabled={!other}
              loading={merge.isPending}
              onClick={() =>
                merge.mutate({
                  name: "kontakte_zusammenfuehren",
                  input: { kontakt: contact.id, aufloesen: other, erwarteteVersion: contact.version },
                })
              }
            >
              Zusammenführen
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}

/** Mehrere Telefonnummern oder Adressen. Eine leere Zeile ist immer da, damit man gleich tippen kann. */
function EntryList(props: {
  label: string;
  add: string;
  type: "tel" | "email";
  values: string[];
  disabled: boolean;
  onChange(values: string[]): void;
}) {
  const { label, values, disabled, onChange } = props;
  const rows = values.length > 0 ? values : [""];
  return (
    <Stack gap={4}>
      {rows.map((value, i) => (
        // Die Position ist hier der Schlüssel: Beim Tippen ändert sich der Wert, nicht die Zeile.
        <Group key={i} gap="xs" wrap="nowrap" align="flex-end">
          <TextInput
            style={{ flex: 1 }}
            label={i === 0 ? label : undefined}
            aria-label={i === 0 ? undefined : `${label} ${i + 1}`}
            type={props.type}
            disabled={disabled}
            value={value}
            onChange={(e) => onChange(rows.map((v, j) => (j === i ? e.target.value : v)))}
          />
          {!disabled && rows.length > 1 && (
            <ActionIcon
              variant="subtle"
              color="gray"
              size="lg"
              aria-label={`${label} ${value || i + 1} entfernen`}
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
            >
              <IconX size={16} />
            </ActionIcon>
          )}
        </Group>
      ))}
      {!disabled && (
        <Button
          variant="subtle"
          size="compact-sm"
          leftSection={<IconPlus size={14} />}
          style={{ alignSelf: "flex-start" }}
          onClick={() => onChange([...rows, ""])}
        >
          {props.add}
        </Button>
      )}
    </Stack>
  );
}

function Timeline({ events }: { events: ContactDetail["verlauf"] }) {
  const documentLink = useDocumentLink();
  return (
    <>
      <Title order={4}>Verlauf</Title>
      {events.length === 0 && <Text c="dimmed">Noch keine E-Mails, Chats oder Gesprächsnotizen.</Text>}
      {events.map((event) => (
        <Card
          key={`${event.art}-${event.id}-${event.datum}`}
          withBorder
          padding="xs"
          style={{ flexShrink: 0 }}
          renderRoot={(props) =>
            event.art === "mail" ? (
              <Link {...props} {...documentLink(event.id)} />
            ) : event.art === "chat" ? (
              <Link {...props} {...documentLink(event.id)} hash={chatDayAnchor(event.datum)} />
            ) : (
              <Link
                {...props}
                to="/tagebuch/$datum"
                params={{ datum: event.datum }}
                search={{ notiz: event.id }}
              />
            )
          }
        >
          <Text size="xs" c="dimmed">
            {formatDate(event.datum)} ·{" "}
            {{ mail: "E-Mail", chat: "WhatsApp", notiz: "Gesprächsnotiz" }[event.art]}
          </Text>
          <Text size="sm" fw={500} style={{ overflowWrap: "anywhere" }}>
            {event.titel}
          </Text>
          <Text size="xs" c="dimmed" lineClamp={2} style={{ overflowWrap: "anywhere" }}>
            {event.detail}
          </Text>
        </Card>
      ))}
    </>
  );
}

function Form({ contact, onCreated }: { contact: ContactInfo; onCreated?(id: string): void }) {
  const readOnly = useStand() !== undefined || contact.archiviert;
  const isNew = contact.id === "";
  const form = useDraft(contact, (c) => c.version, toDraft);
  const save = useCommand((result) => form.accept(result.geaendert));
  const archive = useCommand();
  const { draft, set } = form;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isNew) {
      save.mutate(
        { name: "kontakt_anlegen", input: draft },
        { onSuccess: (result) => result.id && onCreated?.(result.id) },
      );
      return;
    }
    save.mutate({
      name: "kontakt_aendern",
      input: {
        kontakt: contact.id,
        erwarteteVersion: form.version,
        ...changedFields(draft, toDraft(form.base)),
      },
    });
  };

  const input = (key: "name" | "ansprechpartner", label: string, props: object = {}) => (
    <TextInput
      label={label}
      disabled={readOnly}
      value={draft[key]}
      onChange={(e) => set(key, e.target.value)}
      {...props}
    />
  );

  return (
    <Stack component="form" onSubmit={submit}>
      {input("name", "Name", { required: true })}
      {input("ansprechpartner", "Ansprechpartner")}
      <EntryList
        label="Telefon"
        add="Weitere Telefonnummer"
        type="tel"
        values={draft.telefon}
        disabled={readOnly}
        onChange={(v) => set("telefon", v)}
      />
      <EntryList
        label="E-Mail"
        add="Weitere E-Mail-Adresse"
        type="email"
        values={draft.email}
        disabled={readOnly}
        onChange={(v) => set("email", v)}
      />
      <Checkbox
        label="Bauherr"
        description="Die Adresse steht in fast jeder E-Mail und wird deshalb keiner zugeordnet."
        disabled={readOnly}
        checked={draft.bauherr}
        onChange={(e) => set("bauherr", e.target.checked)}
      />
      <Textarea
        label="Notiz"
        autosize
        minRows={2}
        disabled={readOnly}
        value={draft.notiz}
        onChange={(e) => set("notiz", e.target.value)}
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
      {!isNew && !(readOnly && !contact.archiviert) && (
        <Button
          variant="subtle"
          color={contact.archiviert ? "blue" : "red"}
          onClick={() =>
            archive.mutate({
              name: contact.archiviert ? "kontakt_wiederherstellen" : "kontakt_archivieren",
              input: { kontakt: contact.id, erwarteteVersion: contact.version },
            })
          }
        >
          {contact.archiviert ? "Wiederherstellen" : "Archivieren"}
        </Button>
      )}
      {archive.error && <Alert color="red">{archive.error.message}</Alert>}
    </Stack>
  );
}
