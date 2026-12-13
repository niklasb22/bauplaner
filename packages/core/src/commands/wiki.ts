import { z } from "zod";
import { DomainError } from "../errors.ts";
import { type Command, defineCommand, type NewEvent } from "../registry.ts";
import { resolvePage, wikiChildren, wikiPath } from "../wiki.ts";
import { expectedVersion } from "./shared.ts";

const stream = (pageId: string) => `page-${pageId}`;
const title = z.string().trim().min(1).max(200);
const text = z
  .string()
  .max(200_000)
  .describe("Markdown. Verweise als [Name](art:ID), siehe verweise_lesen. Bilder: ![Text](file:HASH).");
const pageRef = z.string().describe("ID oder Titel eines Wissenseintrags");

export const wikiCommands: Command[] = [
  defineCommand({
    name: "wissen_anlegen",
    title: "Wissenseintrag anlegen",
    description:
      "Legt eine Seite in der Wissensdatenbank an, z. B. Überlegungen zur Heizung. Mit uebergeordnet als " +
      "Unterseite.",
    input: z.object({ titel: title, text: text.optional(), uebergeordnet: pageRef.optional() }),
    handle(state, input, { newId }) {
      const parentId = input.uebergeordnet ? resolvePage(state, input.uebergeordnet).id : null;
      const pageId = newId();
      return [
        {
          streamId: stream(pageId),
          type: "WikiPageCreated",
          data: { pageId, title: input.titel, parentId, text: input.text ?? "" },
        },
      ];
    },
  }),
  defineCommand({
    name: "wissen_aendern",
    title: "Wissenseintrag ändern",
    description: "Ändert Titel oder Text. Der Text wird vollständig ersetzt, vorher mit wissen_lesen holen.",
    input: z.object({
      eintrag: pageRef,
      titel: title.optional(),
      text: text.optional(),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const page = resolvePage(state, input.eintrag);
      const changes = {
        ...(input.titel !== undefined && input.titel !== page.title && { title: input.titel }),
        ...(input.text !== undefined && input.text !== page.text && { text: input.text }),
      };
      if (Object.keys(changes).length === 0) return [];
      return [
        {
          streamId: stream(page.id),
          type: "WikiPageChanged",
          data: { pageId: page.id, ...changes },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "wissen_verschieben",
    title: "Wissenseintrag verschieben",
    description: "Hängt eine Seite um und/oder sortiert sie unter ihren Geschwistern.",
    input: z.object({
      eintrag: pageRef,
      uebergeordnet: pageRef.nullable().optional().describe("Neue übergeordnete Seite, null = oberste Ebene"),
      index: z.number().int().nonnegative().optional().describe("Platz ab 0, ohne Angabe ans Ende"),
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input): NewEvent[] {
      const page = resolvePage(state, input.eintrag);
      let parentId = page.parentId;
      if (input.uebergeordnet === null) parentId = null;
      else if (input.uebergeordnet !== undefined) {
        const parent = resolvePage(state, input.uebergeordnet);
        if (wikiPath(state, parent).some((p) => p.id === page.id)) {
          throw new DomainError("ungueltig", "Eine Seite kann nicht in sich selbst verschoben werden.");
        }
        parentId = parent.id;
      }
      const current = wikiChildren(state, page.parentId).findIndex((p) => p.id === page.id);
      const siblings = wikiChildren(state, parentId).filter((p) => p.id !== page.id);
      // Der Index zählt nur sichtbare Geschwister, gespeichert wird der Platz in der vollen Liste.
      const next = siblings.filter((p) => !p.archived)[input.index ?? Number.MAX_SAFE_INTEGER];
      const index = next ? siblings.indexOf(next) : siblings.length;
      if (parentId === page.parentId && index === current) return [];
      return [
        {
          streamId: stream(page.id),
          type: "WikiPageMoved",
          data: { pageId: page.id, parentId, index },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  ...[true, false].map((archive) =>
    defineCommand({
      name: `wissen_${archive ? "archivieren" : "wiederherstellen"}`,
      title: `Wissenseintrag ${archive ? "archivieren" : "wiederherstellen"}`,
      description: archive
        ? "Blendet eine Seite samt Unterseiten aus. Nichts wird gelöscht."
        : "Holt eine archivierte Seite zurück.",
      input: z.object({ eintrag: pageRef, erwarteteVersion: expectedVersion }),
      handle(state, input) {
        const page = resolvePage(state, input.eintrag);
        if (page.archived === archive) return [];
        return [
          {
            streamId: stream(page.id),
            type: archive ? "WikiPageArchived" : "WikiPageRestored",
            data: { pageId: page.id },
            expectedVersion: input.erwarteteVersion,
          },
        ];
      },
    }),
  ),
];
