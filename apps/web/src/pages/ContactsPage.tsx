import type { ContactDetail, ContactInfo } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Button,
  Card,
  Drawer,
  Group,
  Loader,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { Link, useSearch } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useCommand, useContacts, useData, useStand } from "../api.ts";
import { ContactLinks } from "../components/ContactLinks.tsx";
import { PdfButton } from "../components/PdfFile.tsx";
import { SaveBar } from "../components/SaveBar.tsx";
import { formatDate, formatMoney } from "../format.ts";
import { changedFields, useDraft } from "../useDraft.ts";

const toDraft = (c: ContactInfo) => ({
  name: c.name,
  ansprechpartner: c.ansprechpartner,
  telefon: c.telefon,
  email: c.email,
  notiz: c.notiz,
});

const EMPTY: ContactInfo = {
  id: "",
  name: "",
  ansprechpartner: "",
  telefon: "",
  email: "",
  notiz: "",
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
  const contacts = useContacts(showArchived);
  const readOnly = useStand() !== undefined;
  const text = search.toLocaleLowerCase("de");
  const visible = (contacts.data ?? []).filter((c) =>
    `${c.name} ${c.ansprechpartner}`.toLocaleLowerCase("de").includes(text),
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
        {selected && <Existing key={selected} id={selected} />}
      </Drawer>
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
      {contact.data.notizen.length > 0 && <Title order={4}>Gesprächsnotizen</Title>}
      {contact.data.notizen.map((n) => (
        <Anchor
          key={n.id}
          size="sm"
          renderRoot={(props) => (
            <Link {...props} to="/tagebuch/$datum" params={{ datum: n.datum }} search={{ notiz: n.id }} />
          )}
        >
          {formatDate(n.datum)} · {n.titel}
        </Anchor>
      ))}
    </Stack>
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

  const input = (key: keyof typeof draft, label: string, props: object = {}) => (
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
      {input("telefon", "Telefon", { type: "tel" })}
      {input("email", "E-Mail", { type: "email" })}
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
