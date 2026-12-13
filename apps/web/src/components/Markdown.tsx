import { Anchor, Typography } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { flatten, usePositions } from "../api.ts";

export const fileUrl = (hash: string, width?: 400 | 1200) =>
  `/api/dateien/${hash}${width ? `?breite=${width}` : ""}`;

const urlTransform = (url: string) => (/^(pos|file):/.test(url) ? url : defaultUrlTransform(url));

/** Zeigt Markdown an. Positionsverweise tragen den aktuellen Namen, Bilder kommen aus dem eigenen Speicher. */
export function Markdown({ text }: { text: string }) {
  const positions = usePositions(true);
  const names = new Map(flatten(positions.data ?? []).map((p) => [p.id, p.name]));

  return (
    <Typography style={{ overflowWrap: "anywhere" }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        urlTransform={urlTransform}
        components={{
          a({ href, children }) {
            if (href?.startsWith("pos:")) {
              const id = href.slice(4);
              return (
                <Anchor
                  renderRoot={(props) => <Link {...props} to="/positionen" search={{ position: id }} />}
                >
                  {names.get(id) ?? children}
                </Anchor>
              );
            }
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
