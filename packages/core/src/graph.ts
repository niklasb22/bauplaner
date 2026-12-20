// Alles, worauf man verweisen kann, als Knoten, und die Beziehungen dazwischen als Kanten.
import { z } from "zod";
import { chatContacts, chatDays } from "./chat.ts";
import { referenceTargets } from "./documentQueries.ts";
import { contactsOfMail, mailThreads } from "./mail.ts";
import { allTasks } from "./paymentTasks.ts";
import { references } from "./references.ts";
import { defineQuery, type Query } from "./registry.ts";
import { standFields } from "./stand.ts";
import type { State } from "./state.ts";
import { isHidden } from "./tree.ts";
import { wikiHidden } from "./wiki.ts";

export const graphKinds = {
  position: "Position",
  kontakt: "Kontakt",
  rechnung: "Rechnung",
  angebot: "Angebot",
  tag: "Tagebuchtag",
  notiz: "Notiz",
  dokument: "Dokument",
  plan: "Plan",
  mail: "E-Mail",
  wissen: "Wissen",
  aufgabe: "Aufgabe",
} as const;
export type GraphKind = keyof typeof graphKinds;

export interface GraphNode {
  /** `art:id`, bei Tagebuchtagen `tag:JJJJ-MM-TT`. */
  id: string;
  art: GraphKind;
  name: string;
  /** ID innerhalb der Art. */
  ziel: string;
  /** Bei Angeboten die Position, bei Notizen der Tag. */
  ueber?: string;
}

export interface Graph {
  knoten: GraphNode[];
  kanten: [string, string][];
}

const day = (iso: string) => iso.split("-").reverse().join(".");

export function graph(state: State): Graph {
  const nodes = new Map<string, GraphNode>();
  const edges: [string, string][] = [];
  const add = (art: GraphKind, ziel: string, name: string, ueber?: string) =>
    nodes.set(`${art}:${ziel}`, { id: `${art}:${ziel}`, art, ziel, name, ...(ueber && { ueber }) });
  const link = (a: string, b: string) => edges.push([a, b]);
  const dayNode = (date: string) => {
    if (!nodes.has(`tag:${date}`)) add("tag", date, day(date));
    return `tag:${date}`;
  };

  const positions = [...state.positions.values()].filter((p) => !isHidden(state, p));
  for (const p of positions) add("position", p.id, p.name);
  const contacts = [...state.contacts.values()].filter((c) => !c.archived);
  for (const c of contacts) add("kontakt", c.id, c.name);

  const targets = referenceTargets(state);
  const invoices = [...state.invoices.values()].filter((i) => !i.archived);
  for (const i of invoices) {
    add("rechnung", i.id, targets.find((t) => t.art === "rechnung" && t.id === i.id)!.name);
    link(`rechnung:${i.id}`, `kontakt:${i.contactId}`);
    for (const share of i.shares) link(`rechnung:${i.id}`, `position:${share.positionId}`);
  }
  for (const o of state.offers.values()) {
    if (o.archived) continue;
    add("angebot", o.id, targets.find((t) => t.art === "angebot" && t.id === o.id)!.name, o.positionId);
    link(`angebot:${o.id}`, `kontakt:${o.contactId}`);
    link(`angebot:${o.id}`, `position:${o.positionId}`);
  }

  const documents = [...state.documents.values()].filter((d) => !d.archived);
  const documentKey = new Map<string, string>();
  for (const d of documents) {
    const mail = state.mails.get(d.fileHash);
    const art: GraphKind = d.plan ? "plan" : mail ? "mail" : "dokument";
    add(art, d.id, d.title);
    const key = `${art}:${d.id}`;
    documentKey.set(d.id, key);
    for (const position of d.positionIds) link(key, `position:${position}`);
    // Pläne und E-Mails gehören von selbst zum Tagebuch.
    if (d.plan) for (const version of d.versions) link(key, dayNode(version.date));
    if (mail) {
      link(key, dayNode(d.date));
      for (const c of contactsOfMail(state, mail)) link(key, `kontakt:${c.id}`);
    }
    const chat = state.chats.get(d.fileHash);
    if (chat) {
      for (const day of chatDays(chat).keys()) link(key, dayNode(day));
      for (const c of chatContacts(state, d, chat)) link(key, `kontakt:${c.id}`);
    }
  }
  const filed = documents.flatMap((d) => {
    const mail = state.mails.get(d.fileHash);
    return mail ? [{ id: d.id, mail }] : [];
  });
  const threads = mailThreads(filed.map((f) => f.mail));
  const last = new Map<string, string>();
  for (const { id, mail } of [...filed].sort((a, b) =>
    (a.mail.sentAt ?? "").localeCompare(b.mail.sentAt ?? ""),
  )) {
    const thread = threads.get(mail.hash)!;
    const before = last.get(thread);
    if (before) link(before, documentKey.get(id)!);
    last.set(thread, documentKey.get(id)!);
  }

  const pages = [...state.pages.values()].filter((p) => !wikiHidden(state, p));
  for (const page of pages) add("wissen", page.id, page.title);

  const referenced = (from: string, text: string) => {
    for (const { art, id } of references(text)) {
      const to =
        art === "doc"
          ? documentKey.get(id)
          : `${art === "pos" ? "position" : art === "wiki" ? "wissen" : art}:${id}`;
      if (to) link(from, to);
    }
  };

  const tasks = [...allTasks(state)].filter((t) => !t.archived);
  for (const t of tasks) add("aufgabe", t.id, t.title);
  for (const t of tasks) {
    const date = t.doneDate ?? t.dueDate;
    if (date) link(`aufgabe:${t.id}`, dayNode(date));
    referenced(`aufgabe:${t.id}`, t.description);
    if (t.positionId) link(`aufgabe:${t.id}`, `position:${t.positionId}`);
    if (t.contactId) link(`aufgabe:${t.id}`, `kontakt:${t.contactId}`);
  }

  for (const p of positions) {
    if (p.parentId) link(`position:${p.parentId}`, `position:${p.id}`);
    for (const predecessor of p.predecessors) link(`position:${predecessor.id}`, `position:${p.id}`);
    if (p.contactId) link(`position:${p.id}`, `kontakt:${p.contactId}`);
    referenced(`position:${p.id}`, p.description);
  }
  for (const page of pages) {
    if (page.parentId) link(`wissen:${page.parentId}`, `wissen:${page.id}`);
    referenced(`wissen:${page.id}`, page.text);
  }
  for (const entry of state.diary.values()) {
    if (!entry.archived) referenced(dayNode(entry.date), entry.text);
  }
  for (const note of state.notes.values()) {
    if (note.archived) continue;
    add("notiz", note.id, note.title, note.date);
    link(`notiz:${note.id}`, dayNode(note.date));
    for (const participant of note.participantIds) link(`notiz:${note.id}`, `kontakt:${participant}`);
    referenced(`notiz:${note.id}`, note.text);
  }

  // Die Tage hängen der Reihe nach aneinander.
  const days = [...nodes.keys()].filter((key) => key.startsWith("tag:")).sort();
  for (let i = 1; i < days.length; i++) link(days[i - 1]!, days[i]!);

  // Kanten zu Archiviertem entfallen, jede Verbindung zählt nur einmal.
  const seen = new Set<string>();
  return {
    knoten: [...nodes.values()],
    kanten: edges.filter(([a, b]) => {
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      if (a === b || !nodes.has(a) || !nodes.has(b) || seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  };
}

export const graphQueries: Query[] = [
  defineQuery({
    name: "graph_lesen",
    title: "Zusammenhänge lesen",
    description:
      "Liefert alle Dinge des Projekts (knoten) und ihre Beziehungen (kanten), z. B. um zu finden, was " +
      "mit einer Position zusammenhängt.",
    historic: true,
    input: z.object({ ...standFields }),
    run: ({ state }): Graph => graph(state),
  }),
];
