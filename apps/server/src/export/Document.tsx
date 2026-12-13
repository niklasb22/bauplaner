// Die Druckfassung des Projekts als HTML. Seitenumbruch und Inhaltsverzeichnis erledigt Paged.js.
import { contactAddresses } from "@bauplaner/core";
import { LinkContext, type Links } from "./parts.tsx";
import { Contents, Cover, flatten, type Props, SECTIONS } from "./sections.tsx";

export function ExportDocument(props: Props) {
  const { data, options, attachments } = props;
  const has = (id: string) => options.abschnitte.some((a) => a === id);
  // Die Anlagen stehen da, sobald es welche gibt.
  const sections = SECTIONS.filter((s) => (s.id === "anlagen" ? attachments.length > 0 : has(s.id)));
  const links: Links = {
    anchors: new Set(sections.flatMap((s) => s.anker?.(data) ?? [])),
    names: new Map(flatten(data.positionen).map((p) => [p.id, p.name])),
    annex: new Map(attachments.flatMap((a) => a.ids.map((id) => [id, a.nummer] as const))),
    // Der Bauherr steht an fast jeder E-Mail und wird nicht verlinkt.
    contacts: new Map(
      data.kontakte
        .filter((c) => !c.bauherr)
        .flatMap((c) => [...contactAddresses(c.email)].map((address) => [address, c.id] as const)),
    ),
  };

  return (
    <LinkContext value={links}>
      {has("deckblatt") && <Cover {...props} />}
      {has("inhalt") && <Contents sections={sections} data={data} />}
      {sections.map(({ id, titel, Body }) => (
        <section key={id}>
          <h2 id={id}>{titel}</h2>
          <Body {...props} />
        </section>
      ))}
    </LinkContext>
  );
}
