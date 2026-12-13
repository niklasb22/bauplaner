import type { WikiDetail, WikiNode } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Box,
  Breadcrumbs,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  NavLink,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useDebouncedValue, useDisclosure } from "@mantine/hooks";
import { IconPlus } from "@tabler/icons-react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useCommand, useData, useStand } from "../api.ts";
import { Markdown } from "../components/Markdown.tsx";
import { MarkdownEditor } from "../components/MarkdownEditor.tsx";
import { SaveBar } from "../components/SaveBar.tsx";
import { WikiLinks } from "../components/WikiLinks.tsx";
import { formatDate } from "../format.ts";
import { changedFields, useDraft } from "../useDraft.ts";

const flatten = (nodes: WikiNode[], depth = 0): (WikiNode & { tiefe: number; index: number })[] =>
  nodes.flatMap((n, index) => [{ ...n, tiefe: depth, index }, ...flatten(n.kinder, depth + 1)]);

export function WikiPage() {
  const selected = useSearch({ strict: false }).seite ?? null;
  const navigate = useNavigate();
  const select = (id: string | null) => void navigate({ to: "/wissen", search: { seite: id ?? undefined } });
  const readOnly = useStand() !== undefined;
  const [search, setSearch] = useState("");
  const [term] = useDebouncedValue(search.trim(), 250);
  const tree = useData<WikiNode[]>("wissen_baum", term ? { suche: term } : {});
  const pages = flatten(tree.data ?? []);
  const [creating, setCreating] = useState<{ parent: string | null } | null>(null);

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Wissen</Title>
        {!readOnly && (
          <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating({ parent: null })}>
            Neuer Eintrag
          </Button>
        )}
      </Group>
      <Group align="flex-start" wrap="nowrap">
        {/* Am Handy ist nur Platz für eines: die Übersicht oder eine Seite. */}
        <Box w={{ base: "100%", sm: 260 }} display={{ base: selected ? "none" : "block", sm: "block" }}>
          <TextInput
            placeholder="Suchen"
            aria-label="Wissen durchsuchen"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            mb="xs"
          />
          {tree.error && <Alert color="red">{tree.error.message}</Alert>}
          {!tree.data && !tree.error && <Loader />}
          {tree.data && pages.length === 0 && (
            <Text c="dimmed" size="sm">
              {term ? "Nichts gefunden." : "Noch keine Einträge, z. B. Gedanken zur Heizung."}
            </Text>
          )}
          <nav aria-label="Wissensbaum">
            {pages.map((p) => (
              <NavLink
                key={p.id}
                component="button"
                type="button"
                label={p.titel}
                active={p.id === selected}
                pl={12 + p.tiefe * 16}
                onClick={() => select(p.id)}
              />
            ))}
          </nav>
        </Box>
        {selected && (
          <Box flex={1} miw={0}>
            <Anchor component="button" type="button" hiddenFrom="sm" size="sm" onClick={() => select(null)}>
              ← Alle Einträge
            </Anchor>
            <Existing
              key={selected}
              id={selected}
              onCreate={(parent) => setCreating({ parent })}
              onSelect={select}
            />
          </Box>
        )}
      </Group>
      <Modal opened={creating !== null} onClose={() => setCreating(null)} title="Neuer Eintrag">
        {creating && (
          <Create
            parent={creating.parent}
            onCreated={(id) => {
              setCreating(null);
              select(id);
            }}
          />
        )}
      </Modal>
    </Stack>
  );
}

function Create({ parent, onCreated }: { parent: string | null; onCreated(id: string): void }) {
  const [title, setTitle] = useState("");
  const create = useCommand((result) => result.id && onCreated(result.id));
  return (
    <Stack
      component="form"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        create.mutate({
          name: "wissen_anlegen",
          input: { titel: title, ...(parent && { uebergeordnet: parent }) },
        });
      }}
    >
      <TextInput
        label="Titel"
        required
        data-autofocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      {create.error && <Alert color="red">{create.error.message}</Alert>}
      <Button type="submit" loading={create.isPending}>
        Anlegen
      </Button>
    </Stack>
  );
}

interface ExistingProps {
  id: string;
  onCreate(parent: string): void;
  onSelect(id: string | null): void;
}

function Existing({ id, ...rest }: ExistingProps) {
  const page = useData<WikiDetail>("wissen_lesen", { eintrag: id });
  if (page.error && !page.data) return <Alert color="red">{page.error.message}</Alert>;
  if (!page.data) return <Loader />;
  return <Page page={page.data} {...rest} />;
}

const toDraft = (p: WikiDetail) => ({ titel: p.titel, text: p.text });

function Page({ page, onCreate, onSelect }: Omit<ExistingProps, "id"> & { page: WikiDetail }) {
  const historic = useStand() !== undefined;
  const readOnly = historic || page.archiviert;
  const storageKey = readOnly ? undefined : `bauplaner.wissen.${page.id}`;
  const form = useDraft(page, (p) => p.version, toDraft, storageKey);
  const [writing, setWriting] = useState(!page.text || form.restored);
  const save = useCommand((result) => {
    form.accept(result.geaendert);
    setWriting(false);
  });
  const archive = useCommand();
  const [moving, { open: openMove, close: closeMove }] = useDisclosure(false);
  const { draft, set } = form;
  const editing = writing && !readOnly;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      name: "wissen_aendern",
      input: {
        eintrag: page.id,
        erwarteteVersion: form.version,
        ...changedFields(draft, toDraft(form.base)),
      },
    });
  };

  return (
    <Stack component="article">
      {page.pfad.length > 0 && (
        <Breadcrumbs>
          {page.pfad.map((p) => (
            <Anchor key={p.id} component="button" type="button" size="sm" onClick={() => onSelect(p.id)}>
              {p.titel}
            </Anchor>
          ))}
        </Breadcrumbs>
      )}
      {page.archiviert && <Alert>Dieser Eintrag ist archiviert.</Alert>}
      {!readOnly && (
        <SegmentedControl
          value={writing ? "schreiben" : "lesen"}
          onChange={(value) => setWriting(value === "schreiben")}
          data={[
            { value: "lesen", label: "Lesen" },
            { value: "schreiben", label: "Schreiben" },
          ]}
        />
      )}
      {form.restored && <Alert color="blue">Ungespeicherte Eingaben wiederhergestellt.</Alert>}
      {editing ? (
        <Stack component="form" onSubmit={submit}>
          <TextInput
            label="Titel"
            required
            value={draft.titel}
            onChange={(e) => set("titel", e.target.value)}
          />
          <MarkdownEditor label="Text" value={draft.text} onChange={(value) => set("text", value)} />
          <SaveBar
            dirty={form.dirty}
            pending={save.isPending}
            error={save.error}
            onDiscard={() => {
              form.reset();
              save.reset();
            }}
          />
        </Stack>
      ) : (
        <Card withBorder>
          <Title order={3} style={{ overflowWrap: "anywhere" }}>
            {page.titel}
          </Title>
          {form.dirty && (
            <Text size="sm" c="orange">
              Es gibt ungespeicherte Änderungen.
            </Text>
          )}
          {page.text ? <Markdown text={page.text} /> : <Text c="dimmed">Noch kein Text.</Text>}
          {page.geaendertAm && (
            <Text size="xs" c="dimmed">
              Zuletzt geändert am {formatDate(page.geaendertAm)}
            </Text>
          )}
        </Card>
      )}
      {page.unterseiten.length > 0 && <Title order={4}>Unterseiten</Title>}
      {page.unterseiten.map((p) => (
        <Anchor
          key={p.id}
          component="button"
          type="button"
          ta="left"
          size="sm"
          onClick={() => onSelect(p.id)}
        >
          {p.titel}
        </Anchor>
      ))}
      <WikiLinks pages={page.wissen} />
      {page.erwaehnungen.length > 0 && <Title order={4}>Erwähnt im Tagebuch</Title>}
      {page.erwaehnungen.map((hit) => (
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
      {!historic && (
        <Group>
          {!page.archiviert && (
            <>
              <Button variant="light" leftSection={<IconPlus size={16} />} onClick={() => onCreate(page.id)}>
                Unterseite
              </Button>
              <Button variant="default" onClick={openMove}>
                Verschieben
              </Button>
            </>
          )}
          <Button
            variant="subtle"
            color={page.archiviert ? "blue" : "red"}
            onClick={() =>
              archive.mutate({
                name: page.archiviert ? "wissen_wiederherstellen" : "wissen_archivieren",
                input: { eintrag: page.id, erwarteteVersion: page.version },
              })
            }
          >
            {page.archiviert ? "Wiederherstellen" : "Archivieren"}
          </Button>
        </Group>
      )}
      {archive.error && <Alert color="red">{archive.error.message}</Alert>}
      <Modal opened={moving} onClose={closeMove} title="Verschieben">
        <Move page={page} />
      </Modal>
    </Stack>
  );
}

function Move({ page }: { page: WikiDetail }) {
  const move = useCommand();
  // Der ganze Baum, unabhängig davon, was gerade gesucht wird.
  const tree = useData<WikiNode[]>("wissen_baum");
  const pages = flatten(tree.data ?? []);
  const own = pages.find((p) => p.id === page.id);
  // Die Seite selbst und alles darunter kommen als Ziel nicht in Frage.
  const inside = new Set(flatten(own ? [own] : []).map((p) => p.id));
  const siblings = pages.filter((p) => p.uebergeordnetId === page.uebergeordnetId);
  const run = (input: object) =>
    move.mutate({ name: "wissen_verschieben", input: { eintrag: page.id, ...input } });
  return (
    <Stack>
      <Select
        label="Liegt unter"
        searchable
        allowDeselect={false}
        value={page.uebergeordnetId ?? ""}
        data={[
          { value: "", label: "(oberste Ebene)" },
          ...pages.filter((p) => !inside.has(p.id)).map((p) => ({ value: p.id, label: p.titel })),
        ]}
        onChange={(value) => value !== null && run({ uebergeordnet: value || null })}
      />
      <Group grow>
        <Button
          variant="default"
          disabled={!own || own.index === 0}
          onClick={() => run({ index: own!.index - 1 })}
        >
          Nach oben
        </Button>
        <Button
          variant="default"
          disabled={!own || own.index >= siblings.length - 1}
          onClick={() => run({ index: own!.index + 1 })}
        >
          Nach unten
        </Button>
      </Group>
      {move.error && <Alert color="red">{move.error.message}</Alert>}
    </Stack>
  );
}
