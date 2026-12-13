import { type FieldInfo, type FieldType, fieldTypeLabels, type ProjectOverview } from "@bauplaner/core";
import {
  ActionIcon,
  Alert,
  Button,
  Card,
  Group,
  NumberInput,
  Select,
  Stack,
  Switch,
  TagsInput,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { IconArrowDown, IconArrowUp, IconPencil } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { searchPlaces, useCommand, useData, useStand } from "../api.ts";

export function LocationSettings({ project }: { project: ProjectOverview }) {
  const readOnly = useStand() !== undefined;
  const [name, setName] = useState("");
  const [latitude, setLatitude] = useState<number | string>("");
  const [longitude, setLongitude] = useState<number | string>("");
  const places = useMutation({ mutationFn: searchPlaces });
  const save = useCommand(() => {
    places.reset();
    setName("");
    setLatitude("");
    setLongitude("");
  });
  const store = (ort: { name: string; breite: number; laenge: number } | null) =>
    save.mutate({ name: "einstellungen_aendern", input: { ort, erwarteteVersion: project.version } });
  const location = project.ort;

  return (
    <Card withBorder>
      <Stack>
        <Title order={3}>Baustellenort</Title>
        <Text size="sm">
          {location
            ? `${location.name} (${location.latitude.toFixed(3)}, ${location.longitude.toFixed(3)})`
            : "Noch nicht angegeben. Er wird für das Wetter im Bautagebuch gebraucht."}
        </Text>
        {!readOnly && (
          <>
            <Text size="xs" c="dimmed">
              Ortssuche und Wetter kommen von Open-Meteo. Dabei werden Suchbegriff bzw. Koordinaten dorthin
              übertragen.
            </Text>
            <Group
              component="form"
              align="flex-end"
              wrap="nowrap"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                places.mutate(name);
              }}
            >
              <TextInput flex={1} label="Ort suchen" value={name} onChange={(e) => setName(e.target.value)} />
              <Button
                type="submit"
                variant="default"
                loading={places.isPending}
                disabled={name.trim().length < 2}
              >
                Suchen
              </Button>
            </Group>
            {places.data?.length === 0 && <Text c="dimmed">Kein Ort gefunden.</Text>}
            {places.data?.map((place) => (
              <Button
                key={`${place.latitude},${place.longitude}`}
                variant="light"
                justify="flex-start"
                onClick={() => store({ name: place.name, breite: place.latitude, laenge: place.longitude })}
              >
                {[place.name, place.region].filter(Boolean).join(", ")}
              </Button>
            ))}
            <Group align="flex-end" grow>
              <NumberInput
                label="Breitengrad"
                hideControls
                decimalSeparator=","
                value={latitude}
                onChange={setLatitude}
              />
              <NumberInput
                label="Längengrad"
                hideControls
                decimalSeparator=","
                value={longitude}
                onChange={setLongitude}
              />
              <Button
                variant="default"
                disabled={latitude === "" || longitude === ""}
                onClick={() =>
                  store({ name: "Koordinaten", breite: Number(latitude), laenge: Number(longitude) })
                }
              >
                Übernehmen
              </Button>
            </Group>
            {location && (
              <Button variant="subtle" color="red" onClick={() => store(null)}>
                Ort entfernen
              </Button>
            )}
          </>
        )}
        {places.error && <Alert color="red">{places.error.message}</Alert>}
        {save.error && <Alert color="red">{save.error.message}</Alert>}
      </Stack>
    </Card>
  );
}

export function FieldSettings() {
  const readOnly = useStand() !== undefined;
  const fields = useData<FieldInfo[]>("felder_lesen", { mitAusgeblendeten: true });
  const [editing, setEditing] = useState<string | null>(null);
  const run = useCommand();
  const list = fields.data ?? [];
  const change = (field: FieldInfo, input: object) =>
    run.mutate({
      name: "feld_aendern",
      input: { feld: field.id, erwarteteVersion: field.version, ...input },
    });

  return (
    <Card withBorder>
      <Stack>
        <Title order={3}>Felder im Bautagebuch</Title>
        {list.length === 0 && <Text c="dimmed">Noch keine eigenen Felder.</Text>}
        {list.map((field, index) =>
          editing === field.id ? (
            <FieldForm key={field.id} field={field} onDone={() => setEditing(null)} />
          ) : (
            <Group key={field.id} justify="space-between" wrap="nowrap">
              <div>
                <Text fw={500} c={field.ausgeblendet ? "dimmed" : undefined}>
                  {field.bezeichnung}
                </Text>
                <Text size="xs" c="dimmed">
                  {[fieldTypeLabels[field.typ], field.optionen.join(", ")].filter(Boolean).join(": ")}
                </Text>
              </div>
              {!readOnly && (
                <Group gap={4} wrap="nowrap">
                  <ActionIcon
                    variant="subtle"
                    aria-label={`${field.bezeichnung} nach oben`}
                    disabled={index === 0}
                    onClick={() => change(field, { index: index - 1 })}
                  >
                    <IconArrowUp size={16} />
                  </ActionIcon>
                  <ActionIcon
                    variant="subtle"
                    aria-label={`${field.bezeichnung} nach unten`}
                    disabled={index === list.length - 1}
                    onClick={() => change(field, { index: index + 1 })}
                  >
                    <IconArrowDown size={16} />
                  </ActionIcon>
                  <ActionIcon
                    variant="subtle"
                    aria-label={`${field.bezeichnung} bearbeiten`}
                    onClick={() => setEditing(field.id)}
                  >
                    <IconPencil size={16} />
                  </ActionIcon>
                  <Switch
                    aria-label={`${field.bezeichnung} anzeigen`}
                    checked={!field.ausgeblendet}
                    onChange={(e) => change(field, { ausgeblendet: !e.target.checked })}
                  />
                </Group>
              )}
            </Group>
          ),
        )}
        {run.error && <Alert color="red">{run.error.message}</Alert>}
        {!readOnly && <FieldForm />}
      </Stack>
    </Card>
  );
}

/** Ohne `field` wird ein neues Feld angelegt. Der Typ steht danach fest. */
function FieldForm({ field, onDone }: { field?: FieldInfo; onDone?(): void }) {
  const [label, setLabel] = useState(field?.bezeichnung ?? "");
  const [type, setType] = useState<FieldType>(field?.typ ?? "text");
  const [options, setOptions] = useState(field?.optionen ?? []);
  const save = useCommand(() => {
    if (field) return onDone?.();
    setLabel("");
    setOptions([]);
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const optionen = type === "auswahl" ? options : undefined;
    save.mutate(
      field
        ? {
            name: "feld_aendern",
            input: { feld: field.id, bezeichnung: label, optionen, erwarteteVersion: field.version },
          }
        : { name: "feld_anlegen", input: { bezeichnung: label, typ: type, optionen } },
    );
  };

  return (
    <Stack component="form" onSubmit={submit} gap="xs">
      <Group grow align="flex-end">
        <TextInput
          label={field ? "Bezeichnung" : "Neues Feld"}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        {!field && (
          <Select
            label="Typ"
            allowDeselect={false}
            data={Object.entries(fieldTypeLabels).map(([value, text]) => ({ value, label: text }))}
            value={type}
            onChange={(value) => setType(value as FieldType)}
          />
        )}
      </Group>
      {type === "auswahl" && (
        <TagsInput
          label="Optionen"
          description="Jede mit Enter bestätigen"
          value={options}
          onChange={setOptions}
        />
      )}
      {save.error && <Alert color="red">{save.error.message}</Alert>}
      <Group justify="flex-end">
        {field && (
          <Button variant="default" onClick={onDone}>
            Abbrechen
          </Button>
        )}
        <Button type="submit" variant="light" loading={save.isPending} disabled={!label.trim()}>
          {field ? "Übernehmen" : "Feld anlegen"}
        </Button>
      </Group>
    </Stack>
  );
}
