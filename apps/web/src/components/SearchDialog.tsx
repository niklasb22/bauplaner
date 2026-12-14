import type { Marked, SearchHit, SearchKind } from "@bauplaner/core";
import {
  ActionIcon,
  Alert,
  Group,
  Kbd,
  Loader,
  Modal,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { useDebouncedValue, useHotkeys, useMediaQuery } from "@mantine/hooks";
import {
  IconAddressBook,
  IconBook,
  IconBrandWhatsapp,
  IconCalendarEvent,
  IconCheckbox,
  IconFileText,
  IconHierarchy2,
  IconMessages,
  IconReceipt,
  IconReceiptEuro,
  IconSearch,
} from "@tabler/icons-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type KeyboardEvent, useEffect, useState } from "react";
import { search } from "../api.ts";
import { chatDayAnchor } from "./ChatView.tsx";

const KINDS: Record<SearchKind, { label: string; icon: typeof IconSearch }> = {
  position: { label: "Positionen", icon: IconHierarchy2 },
  kontakt: { label: "Kontakte", icon: IconAddressBook },
  dokument: { label: "Dokumente", icon: IconFileText },
  chat: { label: "WhatsApp", icon: IconBrandWhatsapp },
  angebot: { label: "Angebote", icon: IconReceipt },
  rechnung: { label: "Rechnungen", icon: IconReceiptEuro },
  tag: { label: "Tagebuch", icon: IconCalendarEvent },
  notiz: { label: "Gesprächsnotizen", icon: IconMessages },
  wissen: { label: "Wissen", icon: IconBook },
  aufgabe: { label: "Aufgaben", icon: IconCheckbox },
};

/** Wohin ein Treffer führt. */
function target(hit: SearchHit) {
  switch (hit.art) {
    case "position":
      return { to: "/positionen", search: { position: hit.id } } as const;
    case "kontakt":
      return { to: "/kontakte", search: { kontakt: hit.id } } as const;
    case "dokument":
      return { to: "/dokumente", search: { dokument: hit.id } } as const;
    case "chat":
      return { to: "/dokumente", search: { dokument: hit.id }, hash: chatDayAnchor(hit.anker!) } as const;
    case "angebot":
      return { to: "/dokumente", search: { angebot: hit.id } } as const;
    case "rechnung":
      return { to: "/kosten", search: { rechnung: hit.id } } as const;
    case "tag":
      return { to: "/tagebuch/$datum", params: { datum: hit.id } } as const;
    case "notiz":
      return { to: "/tagebuch/$datum", params: { datum: hit.datum! }, search: { notiz: hit.id } } as const;
    case "wissen":
      return { to: "/wissen", search: { seite: hit.id } } as const;
    case "aufgabe":
      return { to: "/aufgaben", search: { aufgabe: hit.id } } as const;
  }
}

function Highlighted({ parts }: { parts: Marked[] }) {
  return parts.map((part, i) =>
    part.treffer ? (
      <mark key={i} style={{ background: "var(--mantine-color-yellow-light)", color: "inherit", padding: 0 }}>
        {part.text}
      </mark>
    ) : (
      <span key={i}>{part.text}</span>
    ),
  );
}

/** Lupe in der Kopfzeile; Strg+K oder ⌘K öffnet die Suche überall. */
export function SearchButton() {
  const [opened, setOpened] = useState(false);
  // Auch aus Eingabefeldern heraus.
  useHotkeys([["mod+K", () => setOpened(true)]], [], true);
  return (
    <>
      <Tooltip label="Suche öffnen (Strg+K)">
        <ActionIcon variant="default" size="lg" aria-label="Suche öffnen" onClick={() => setOpened(true)}>
          <IconSearch size={18} />
        </ActionIcon>
      </Tooltip>
      <SearchDialog opened={opened} onClose={() => setOpened(false)} />
    </>
  );
}

function SearchDialog({ opened, onClose }: { opened: boolean; onClose(): void }) {
  const [text, setText] = useState("");
  const [query] = useDebouncedValue(text.trim(), 150);
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const small = useMediaQuery("(max-width: 48em)");
  const result = useQuery({
    queryKey: ["suche", query],
    queryFn: () => search(query),
    enabled: opened && query.length >= 2,
    placeholderData: keepPreviousData,
  });
  const hits = query.length >= 2 ? (result.data ?? []) : [];

  // Gruppen in der Reihenfolge ihres besten Treffers, darin nach Rang.
  const groups = new Map<SearchKind, SearchHit[]>();
  for (const hit of hits) groups.set(hit.art, [...(groups.get(hit.art) ?? []), hit]);
  const ordered = [...groups.values()].flat();
  useEffect(() => setActive(0), [query]);

  const open = (hit: SearchHit) => {
    onClose();
    void navigate(target(hit));
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (ordered.length ? (i + step + ordered.length) % ordered.length : 0));
    } else if (event.key === "Enter" && ordered[active]) {
      event.preventDefault();
      open(ordered[active]);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Suchen"
      size="lg"
      fullScreen={small}
      scrollAreaComponent={ScrollArea.Autosize}
    >
      <Stack gap="sm">
        <TextInput
          data-autofocus
          aria-label="Suchbegriff"
          placeholder="Positionen, Kontakte, Dokumente, Chats, Tagebuch …"
          leftSection={<IconSearch size={16} />}
          rightSection={result.isFetching ? <Loader size="xs" /> : null}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={keys}
        />
        {result.error && <Alert color="red">{result.error.message}</Alert>}
        {query.length < 2 && (
          <Text size="sm" c="dimmed">
            Sucht überall, auch im Text von PDFs, E-Mails und WhatsApp-Chats. Tippfehler und Wortteile sind
            kein Problem. Mit <Kbd>↑</Kbd> <Kbd>↓</Kbd> wählen, mit <Kbd>Enter</Kbd> öffnen.
          </Text>
        )}
        {query.length >= 2 && result.data && hits.length === 0 && <Text c="dimmed">Nichts gefunden.</Text>}
        <div role="listbox" aria-label="Treffer">
          {[...groups].map(([art, items]) => {
            const { label, icon: Icon } = KINDS[art];
            return (
              <Stack key={art} gap={2} mb="sm">
                <Group gap={6} c="dimmed">
                  <Icon size={14} />
                  <Text size="xs" fw={600} tt="uppercase">
                    {label}
                  </Text>
                </Group>
                {items.map((hit) => {
                  const index = ordered.indexOf(hit);
                  const selected = index === active;
                  return (
                    <UnstyledButton
                      key={`${hit.art}-${hit.id}-${hit.anker ?? ""}`}
                      role="option"
                      aria-selected={selected}
                      onClick={() => open(hit)}
                      onMouseEnter={() => setActive(index)}
                      p="xs"
                      style={{
                        borderRadius: "var(--mantine-radius-sm)",
                        background: selected ? "var(--mantine-color-default-hover)" : undefined,
                      }}
                    >
                      <Group gap="xs" wrap="nowrap" justify="space-between">
                        <Text fw={500} truncate>
                          <Highlighted parts={hit.titel} />
                        </Text>
                        <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
                          {hit.untertitel}
                        </Text>
                      </Group>
                      {hit.auszug.length > 0 && (
                        <Text size="sm" c="dimmed" lineClamp={2}>
                          <Highlighted parts={hit.auszug} />
                        </Text>
                      )}
                    </UnstyledButton>
                  );
                })}
              </Stack>
            );
          })}
        </div>
      </Stack>
    </Modal>
  );
}
