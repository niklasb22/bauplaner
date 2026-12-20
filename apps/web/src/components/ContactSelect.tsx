import { Alert, Select, Stack } from "@mantine/core";
import { useState } from "react";
import { useCommand, useContacts } from "../api.ts";
import { fuzzyOptions } from "../fuzzy.ts";

const CREATE = "__neu__";

interface Props {
  label: string;
  value: string | null;
  onChange(id: string | null): void;
  disabled?: boolean;
}

/** Kontaktauswahl, in der ein neuer Kontakt direkt angelegt werden kann. */
export function ContactSelect({ label, value, onChange, disabled }: Props) {
  // Auch archivierte laden, damit ein bereits gewählter Kontakt seinen Namen behält.
  const contacts = useContacts(true);
  const [search, setSearch] = useState("");
  const create = useCommand();
  const all = contacts.data ?? [];
  const typed = search.trim();
  const known = all.some((c) => c.name.toLocaleLowerCase("de") === typed.toLocaleLowerCase("de"));

  const data = all
    .filter((c) => !c.archiviert || c.id === value)
    .map((c) => ({ value: c.id, label: c.name }));
  if (typed && !known) data.push({ value: CREATE, label: `„${typed}“ neu anlegen` });

  const select = async (next: string | null) => {
    if (next !== CREATE) return onChange(next);
    const result = await create.mutateAsync({ name: "kontakt_anlegen", input: { name: typed } });
    // Erst übernehmen, dann nachladen: Wer sofort speichert, soll den Kontakt nicht verlieren.
    onChange(result.id ?? null);
    await contacts.refetch();
  };

  return (
    <Stack gap="xs">
      <Select
        label={label}
        placeholder="Kein Kontakt"
        data={data}
        value={value}
        onChange={(next) => void select(next).catch(() => {})}
        onSearchChange={setSearch}
        filter={({ options, search, limit }) => {
          const add = options.find((o) => "value" in o && o.value === CREATE);
          const matches = fuzzyOptions({ options: options.filter((o) => o !== add), search, limit });
          return add ? [...matches, add] : matches;
        }}
        searchable
        clearable
        disabled={disabled}
      />
      {create.error && <Alert color="red">{create.error.message}</Alert>}
    </Stack>
  );
}
