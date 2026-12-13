import type { FieldInfo, FieldValue } from "@bauplaner/core";
import { MultiSelect, NumberInput, Select, Textarea } from "@mantine/core";
import { useContacts } from "../api.ts";

interface Props {
  field: FieldInfo;
  value: FieldValue | undefined;
  /** `undefined` entfernt den Wert. */
  onChange(value: FieldValue | undefined): void;
}

export function FieldInput({ field, value, onChange }: Props) {
  const contacts = useContacts(true);
  const label = field.ausgeblendet ? `${field.bezeichnung} (ausgeblendet)` : field.bezeichnung;

  switch (field.typ) {
    case "text":
      return (
        <Textarea
          label={label}
          autosize
          value={(value as string | undefined) ?? ""}
          onChange={(e) => onChange(e.target.value || undefined)}
        />
      );
    case "zahl":
      return (
        <NumberInput
          label={label}
          decimalSeparator=","
          hideControls
          inputMode="decimal"
          value={(value as number | undefined) ?? ""}
          onChange={(next) => onChange(typeof next === "number" ? next : next ? Number(next) : undefined)}
        />
      );
    case "ja_nein":
      return (
        <Select
          label={label}
          clearable
          data={["Ja", "Nein"]}
          value={value === undefined ? null : value ? "Ja" : "Nein"}
          onChange={(next) => onChange(next === null ? undefined : next === "Ja")}
        />
      );
    case "auswahl": {
      const current = value as string | undefined;
      // Ein früher gewählter Wert bleibt wählbar, auch wenn die Option entfernt wurde.
      const data =
        current && !field.optionen.includes(current) ? [...field.optionen, current] : field.optionen;
      return (
        <Select
          label={label}
          clearable
          data={data}
          value={current ?? null}
          onChange={(next) => onChange(next ?? undefined)}
        />
      );
    }
    case "kontakte": {
      const selected = (value as string[] | undefined) ?? [];
      return (
        <MultiSelect
          label={label}
          searchable
          clearable
          hidePickedOptions
          data={(contacts.data ?? [])
            .filter((c) => !c.archiviert || selected.includes(c.id))
            .map((c) => ({ value: c.id, label: c.name }))}
          value={selected}
          onChange={(next) => onChange(next.length ? next : undefined)}
        />
      );
    }
  }
}
