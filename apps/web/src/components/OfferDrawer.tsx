import type { OfferDetail } from "@bauplaner/core";
import {
  Alert,
  Anchor,
  Button,
  Drawer,
  Group,
  Loader,
  NumberInput,
  Select,
  Stack,
  Textarea,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconDownload } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { flatten, useCommand, useData, usePositions, useStand } from "../api.ts";
import { moneyInput } from "../format.ts";
import { changedFields, useDraft } from "../useDraft.ts";
import { ContactSelect } from "./ContactSelect.tsx";
import { DiaryMentions } from "./DocumentDrawer.tsx";
import { fileUrl } from "./Markdown.tsx";
import { PdfButton } from "./PdfFile.tsx";
import { SaveBar } from "./SaveBar.tsx";
import { Versions } from "./Versions.tsx";
import { WikiLinks } from "./WikiLinks.tsx";

/** Ein Angebot mit seinen Fassungen. Datum und Betrag gehören zur aktuellen Fassung. */
export function OfferDrawer({ id, onClose }: { id: string | null; onClose(): void }) {
  return (
    <Drawer opened={id !== null} onClose={onClose} position="right" size="lg" title="Angebot">
      {id && <Existing key={id} id={id} />}
    </Drawer>
  );
}

function Existing({ id }: { id: string }) {
  const offer = useData<OfferDetail>("angebot_lesen", { angebot: id });
  if (offer.error && !offer.data) return <Alert color="red">{offer.error.message}</Alert>;
  if (!offer.data) return <Loader />;
  return <Form offer={offer.data} />;
}

const toDraft = (o: OfferDetail) => ({
  kontakt: o.kontakt.id,
  position: o.positionId,
  datum: o.datum,
  betrag: o.betrag,
  notiz: o.notiz,
});

function Form({ offer }: { offer: OfferDetail }) {
  const historic = useStand() !== undefined;
  const readOnly = historic || offer.archiviert;
  const positions = usePositions(true);
  const form = useDraft(offer, (o) => o.version, toDraft);
  const save = useCommand((result) => form.accept(result.geaendert));
  const archive = useCommand();
  const { draft, set } = form;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      name: "angebot_aendern",
      input: {
        angebot: offer.id,
        erwarteteVersion: form.version,
        ...changedFields(draft, toDraft(form.base)),
      },
    });
  };

  return (
    <Stack>
      {offer.archiviert && <Alert>Dieses Angebot ist archiviert.</Alert>}
      <Group gap="xs">
        <PdfButton file={offer.datei} />
        <Button
          component="a"
          href={fileUrl(offer.datei.hash)}
          download={offer.datei.name}
          size="compact-sm"
          variant="light"
          leftSection={<IconDownload size={16} />}
        >
          Herunterladen
        </Button>
        <Anchor
          size="sm"
          renderRoot={(props) => <Link {...props} to="/positionen" search={{ position: offer.positionId }} />}
        >
          Zur Position
        </Anchor>
      </Group>
      <Stack component="form" onSubmit={submit}>
        <ContactSelect
          label="Anbieter"
          disabled={readOnly}
          value={draft.kontakt}
          onChange={(value) => value && set("kontakt", value)}
        />
        <Select
          label="Position"
          searchable
          disabled={readOnly}
          data={flatten(positions.data ?? [])
            .filter((p) => !p.archiviert || p.id === draft.position)
            .map((p) => ({ value: p.id, label: p.pfad }))}
          value={draft.position}
          onChange={(value) => value && set("position", value)}
        />
        <Group grow align="flex-start">
          <DateInput
            label="Datum der aktuellen Fassung"
            valueFormat="DD.MM.YYYY"
            disabled={readOnly}
            value={draft.datum}
            onChange={(value) => value && set("datum", value)}
          />
          <NumberInput
            label="Betrag (brutto)"
            {...moneyInput}
            disabled={readOnly}
            value={draft.betrag}
            onChange={(value) => typeof value === "number" && set("betrag", value)}
          />
        </Group>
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
      </Stack>
      <Versions
        owner={{ art: "angebot", id: offer.id, version: offer.version }}
        versions={offer.fassungen}
        readOnly={readOnly}
      />
      <WikiLinks pages={offer.wissen} />
      <DiaryMentions hits={offer.erwaehnungen} />
      {!historic && (
        <Button
          variant="subtle"
          color={offer.archiviert ? "blue" : "red"}
          loading={archive.isPending}
          onClick={() =>
            archive.mutate({
              name: offer.archiviert ? "angebot_wiederherstellen" : "angebot_archivieren",
              input: { angebot: offer.id, erwarteteVersion: offer.version },
            })
          }
        >
          {offer.archiviert ? "Wiederherstellen" : "Archivieren"}
        </Button>
      )}
      {archive.error && <Alert color="red">{archive.error.message}</Alert>}
    </Stack>
  );
}
