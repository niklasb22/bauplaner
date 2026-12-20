import type { DocumentInfo, InvoiceInfo, OfferInfo } from "@bauplaner/core";
import { Card, Group, Stack, Text, UnstyledButton } from "@mantine/core";
import {
  IconBrandWhatsapp,
  IconFile,
  IconFileEuro,
  IconFileTypePdf,
  IconMail,
  IconPhoto,
  IconReceipt,
} from "@tabler/icons-react";
import { formatDate, formatMoney } from "../format.ts";

export type ListEntry =
  | { art: "rechnung"; item: InvoiceInfo }
  | { art: "doc"; item: DocumentInfo }
  | { art: "angebot"; item: OfferInfo };

const icon = (file: DocumentInfo["datei"]) => {
  if (file.mimeType === "application/pdf") return IconFileTypePdf;
  if (file.mimeType.startsWith("image/")) return IconPhoto;
  if (file.mimeType === "message/rfc822" || /\.eml$/i.test(file.name)) return IconMail;
  return IconFile;
};

function view(entry: ListEntry) {
  if (entry.art === "rechnung") {
    const i = entry.item;
    return {
      key: `rechnung-${i.id}`,
      Icon: IconReceipt,
      title: ["Rechnung", i.kontakt.name, i.nummer].filter(Boolean).join(" "),
      archived: i.archiviert,
      details: [
        i.datum && formatDate(i.datum),
        formatMoney(i.betrag),
        i.status,
        i.ueberfaellig && "überfällig",
        !i.datei && "Ohne PDF",
        ...i.aufteilung.map((a) => a.pfad),
      ],
    };
  }
  if (entry.art === "angebot") {
    const o = entry.item;
    return {
      key: `angebot-${o.id}`,
      Icon: IconFileEuro,
      title: `Angebot ${o.kontakt.name}`,
      archived: o.archiviert,
      details: [
        o.fassungen.length > 1 ? `Fassung ${o.fassungen.length}` : "",
        formatDate(o.datum),
        formatMoney(o.betrag),
        o.pfad,
      ],
    };
  }
  const d = entry.item;
  if (d.chat) {
    const range = d.chat.von && d.chat.bis && d.chat.von !== d.chat.bis ? `${formatDate(d.chat.von)} – ` : "";
    return {
      key: d.id,
      Icon: IconBrandWhatsapp,
      title: d.titel,
      archived: d.archiviert,
      details: [
        `${d.chat.nachrichten} Nachrichten`,
        d.chat.bis && range + formatDate(d.chat.bis),
        ...d.chat.kontakte.map((c) => c.name),
        ...d.positionen.map((p) => p.pfad),
      ],
    };
  }
  return {
    key: d.id,
    Icon: icon(d.datei),
    title: d.titel,
    archived: d.archiviert,
    details: [
      d.plan ? `Plan, Fassung ${d.fassungen.length}` : "",
      formatDate(d.fassungen.at(-1)?.datum ?? d.datum),
      d.mail?.von,
      ...d.positionen.map((p) => p.pfad),
    ],
  };
}

export function DocumentList({
  entries,
  onSelect,
}: {
  entries: ListEntry[];
  onSelect(entry: ListEntry): void;
}) {
  return (
    <Stack gap="xs">
      {entries.map((entry) => {
        const { key, Icon, title, archived, details } = view(entry);
        return (
          <Card key={key} withBorder padding="sm">
            <UnstyledButton onClick={() => onSelect(entry)}>
              <Group wrap="nowrap" align="flex-start">
                <Icon size={24} aria-hidden style={{ flexShrink: 0 }} />
                <div style={{ minWidth: 0 }}>
                  <Text fw={500} style={{ overflowWrap: "anywhere" }}>
                    {title}
                    {archived && " (archiviert)"}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {details.filter(Boolean).join(" · ")}
                  </Text>
                </div>
              </Group>
            </UnstyledButton>
          </Card>
        );
      })}
    </Stack>
  );
}
