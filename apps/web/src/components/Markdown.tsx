import { internalUrl, parseReference, type ReferenceKind } from "@bauplaner/core";
import { Anchor, Typography } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { useReferences } from "../api.ts";
import { useDocumentLink } from "../documentLink.ts";

export const fileUrl = (hash: string, width?: 400 | 1200) =>
  `/api/dateien/${hash}${width ? `?breite=${width}` : ""}`;

const urlTransform = (url: string) => (internalUrl.test(url) ? url : defaultUrlTransform(url));

/** Verweis auf etwas in der App. Positionen tragen ihren aktuellen Namen. */
function Reference({ art, id, children }: { art: ReferenceKind; id: string; children: ReactNode }) {
  const targets = useReferences();
  const documentLink = useDocumentLink();
  const target = targets.data?.find((t) => t.art === art && t.id === id);
  const link = {
    pos: { to: "/positionen", search: { position: id } },
    doc: documentLink(id),
    rechnung: { to: "/kosten", search: { rechnung: id } },
    angebot: { to: "/positionen", search: { position: target?.positionId } },
    wiki: { to: "/wissen", search: { seite: id } },
    aufgabe: { to: "/aufgaben", search: { aufgabe: id } },
  } as const;
  return (
    <Anchor renderRoot={(props) => <Link {...props} {...link[art]} />}>
      {(art === "pos" && target?.name) || children}
    </Anchor>
  );
}

/** Zeigt Markdown an. Positionsverweise tragen den aktuellen Namen, Bilder kommen aus dem eigenen Speicher. */
export function Markdown({ text }: { text: string }) {
  return (
    <Typography style={{ overflowWrap: "anywhere" }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        urlTransform={urlTransform}
        components={{
          a({ href, children }) {
            const reference = href ? parseReference(href) : null;
            if (reference) return <Reference {...reference}>{children}</Reference>;
            const url = href?.startsWith("file:") ? fileUrl(href.slice(5)) : href;
            return (
              <Anchor href={url} target="_blank" rel="noreferrer">
                {children}
              </Anchor>
            );
          },
          img({ src, alt }) {
            const url = typeof src === "string" ? src : "";
            // Fremde Adressen werden nicht geladen, nur verlinkt.
            if (!url.startsWith("file:")) {
              return (
                <Anchor href={url} target="_blank" rel="noreferrer">
                  {alt || url}
                </Anchor>
              );
            }
            const hash = url.slice(5);
            return (
              <a href={fileUrl(hash)} target="_blank" rel="noreferrer">
                <img
                  src={fileUrl(hash, 1200)}
                  alt={alt ?? ""}
                  style={{ maxWidth: "100%", maxHeight: 480, borderRadius: 4 }}
                />
              </a>
            );
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </Typography>
  );
}
