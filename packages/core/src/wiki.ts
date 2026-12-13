// Die Wissensdatenbank: Markdown-Seiten als Baum.
import { z } from "zod";
import { type DiaryHit, mentionsOf } from "./diary.ts";
import { DomainError } from "./errors.ts";
import { type ReferenceKind, references } from "./references.ts";
import { defineQuery, type Query } from "./registry.ts";
import { standFields } from "./stand.ts";
import { ROOT, type State, type WikiPage } from "./state.ts";

export interface WikiNode {
  id: string;
  titel: string;
  uebergeordnetId: string | null;
  archiviert: boolean;
  version: number;
  kinder: WikiNode[];
}

export interface WikiLink {
  id: string;
  titel: string;
}

export interface WikiDetail {
  id: string;
  titel: string;
  text: string;
  uebergeordnetId: string | null;
  /** Titel der übergeordneten Seiten, oberste zuerst. */
  pfad: WikiLink[];
  unterseiten: WikiLink[];
  /** Andere Seiten und Tage, die hierauf verweisen. */
  wissen: WikiLink[];
  erwaehnungen: DiaryHit[];
  geaendertAm: string | null;
  archiviert: boolean;
  version: number;
}

export function wikiChildren(state: State, parentId: string | null): WikiPage[] {
  return (state.pageChildren.get(parentId ?? ROOT) ?? []).map((id) => state.pages.get(id)!);
}

/** Die Seite samt allen übergeordneten, oberste zuerst. */
export function wikiPath(state: State, page: WikiPage): WikiPage[] {
  const path = [page];
  for (let id = page.parentId; id; id = path[0]!.parentId) path.unshift(state.pages.get(id)!);
  return path;
}

export const wikiHidden = (state: State, page: WikiPage): boolean =>
  wikiPath(state, page).some((p) => p.archived);

/** Findet eine Seite über ID oder Titel. */
export function resolvePage(state: State, ref: string): WikiPage {
  const byId = state.pages.get(ref.trim());
  if (byId) return byId;
  const wanted = ref.trim().toLocaleLowerCase("de");
  const matches = [...state.pages.values()].filter(
    (p) => p.title.toLocaleLowerCase("de") === wanted && !wikiHidden(state, p),
  );
  if (matches.length === 1) return matches[0]!;
  if (matches.length === 0) throw new DomainError("nicht_gefunden", `Wissenseintrag „${ref}“ nicht gefunden`);
  const list = matches.map((p) => p.id).join(", ");
  throw new DomainError("ungueltig", `„${ref}“ ist mehrdeutig. Bitte die ID verwenden: ${list}`);
}

/** Seiten, die auf etwas verweisen. */
export const pagesMentioning = (state: State, art: ReferenceKind, id: string): WikiLink[] =>
  [...state.pages.values()]
    .filter((p) => !wikiHidden(state, p) && references(p.text).some((r) => r.art === art && r.id === id))
    .map((p) => ({ id: p.id, titel: p.title }))
    .sort((a, b) => a.titel.localeCompare(b.titel, "de"));

export const wikiQueries: Query[] = [
  defineQuery({
    name: "wissen_baum",
    title: "Wissensdatenbank auflisten",
    description:
      "Liefert die Wissenseinträge als Baum. Mit suche nur die, deren Titel oder Text alle Wörter enthält, " +
      "samt ihren übergeordneten.",
    historic: true,
    input: z.object({
      suche: z.string().optional(),
      mitArchivierten: z.boolean().default(false),
      ...standFields,
    }),
    run({ state }, input): WikiNode[] {
      const words = (input.suche ?? "").toLocaleLowerCase("de").split(/\s+/).filter(Boolean);
      const matches = (p: WikiPage) => {
        const text = `${p.title} ${p.text}`.toLocaleLowerCase("de");
        return words.every((word) => text.includes(word));
      };
      const tree = (parentId: string | null): WikiNode[] =>
        wikiChildren(state, parentId)
          .filter((p) => input.mitArchivierten || !p.archived)
          .flatMap((p) => {
            const kinder = tree(p.id);
            if (kinder.length === 0 && !matches(p)) return [];
            return [
              {
                id: p.id,
                titel: p.title,
                uebergeordnetId: p.parentId,
                archiviert: wikiHidden(state, p),
                version: state.streamVersions.get(`page-${p.id}`) ?? 0,
                kinder,
              },
            ];
          });
      return tree(null);
    },
  }),
  defineQuery({
    name: "wissen_lesen",
    title: "Wissenseintrag lesen",
    description: "Liefert einen Wissenseintrag mit Text, Unterseiten und den Stellen, die darauf verweisen.",
    historic: true,
    input: z.object({ eintrag: z.string().describe("ID oder Titel"), ...standFields }),
    run({ state }, input): WikiDetail {
      const page = resolvePage(state, input.eintrag);
      return {
        id: page.id,
        titel: page.title,
        text: page.text,
        uebergeordnetId: page.parentId,
        pfad: wikiPath(state, page)
          .slice(0, -1)
          .map((p) => ({ id: p.id, titel: p.title })),
        unterseiten: wikiChildren(state, page.id)
          .filter((p) => !p.archived)
          .map((p) => ({ id: p.id, titel: p.title })),
        wissen: pagesMentioning(state, "wiki", page.id).filter((p) => p.id !== page.id),
        erwaehnungen: mentionsOf(state, "wiki", page.id),
        geaendertAm: page.changedAt,
        archiviert: wikiHidden(state, page),
        version: state.streamVersions.get(`page-${page.id}`) ?? 0,
      };
    },
  }),
];
