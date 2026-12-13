// Verweise in Markdown-Texten: `[Name](art:<id>)` auf Dinge, `![Text](file:<hash>)` auf Bilder.

export const referenceKinds = ["pos", "doc", "rechnung", "angebot", "wiki", "aufgabe"] as const;
export type ReferenceKind = (typeof referenceKinds)[number];

/** Alle Adressen, die nur innerhalb der App gelten. */
export const internalUrl = new RegExp(`^(${[...referenceKinds, "file"].join("|")}):`);

/** Zerlegt `doc:<id>` in Art und ID, oder null. */
export function parseReference(url: string): { art: ReferenceKind; id: string } | null {
  const [art, id] = url.split(":", 2);
  return id && referenceKinds.includes(art as ReferenceKind) ? { art: art as ReferenceKind, id } : null;
}

export const references = (text: string): { art: ReferenceKind; id: string }[] =>
  [...text.matchAll(new RegExp(`\\]\\((${referenceKinds.join("|")}):([0-9a-f-]{36})\\)`, "g"))].map((m) => ({
    art: m[1] as ReferenceKind,
    id: m[2]!,
  }));

export const imageReferences = (text: string): string[] =>
  [...text.matchAll(/\]\(file:([0-9a-f]{64})\)/g)].map((m) => m[1]!);

/** Markdown-Verweis auf ein Ding. Klammern im Namen würden den Verweis zerbrechen. */
export const referenceLink = (art: ReferenceKind, id: string, name: string): string =>
  `[${name.replace(/[[\]]/g, "")}](${art}:${id})`;
