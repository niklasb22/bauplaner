// Automatische Vorwärtsplanung (ZP-03). Reine Funktionen auf dem Zustand.
//
// Geplant werden nur Positionen ohne Unterpositionen. Übergeordnete umspannen ihre Kinder.
// Eine Abhängigkeit oder ein „frühestens am“ an einer übergeordneten Position gilt für alles darunter.
import type { Position, State } from "./state.ts";
import { activeChildren, ancestry, isHidden } from "./tree.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Kalendertage seit 1970, damit sich ohne Zeitzonen rechnen lässt. */
export const toDay = (iso: string): number => Date.parse(iso) / DAY_MS;
export const fromDay = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

export interface Plan {
  /** Erster Tag. */
  start: string;
  /** Letzter Tag. Bei Dauer 0 (Meilenstein) gleich dem Start. */
  end: string;
  /** Belegte Kalendertage. */
  days: number;
  /** Teil einer zirkulären Abhängigkeit oder davon abhängig. Die Termine sind dann nicht verlässlich. */
  cycle: boolean;
}

interface Span {
  start: number;
  /** Erster Tag danach. */
  endExclusive: number;
  cycle: boolean;
}

const leavesOf = (state: State, position: Position): Position[] => {
  const children = activeChildren(state, position.id);
  return children.length === 0 ? [position] : children.flatMap((child) => leavesOf(state, child));
};

const allLeaves = (state: State): Position[] =>
  activeChildren(state, null).flatMap((root) => leavesOf(state, root));

/** Vorgänger-Blätter jedes Blatts, mit der längsten Wartezeit. */
function leafGraph(state: State, leaves: Position[]) {
  const graph = new Map<string, Map<string, number>>();
  for (const leaf of leaves) {
    const predecessors = new Map<string, number>();
    for (const node of ancestry(state, leaf)) {
      for (const { id, lagDays } of node.predecessors) {
        const predecessor = state.positions.get(id);
        if (!predecessor || isHidden(state, predecessor)) continue;
        for (const source of leavesOf(state, predecessor)) {
          predecessors.set(source.id, Math.max(lagDays, predecessors.get(source.id) ?? 0));
        }
      }
    }
    graph.set(leaf.id, predecessors);
  }
  return graph;
}

/** Sortiert so, dass Vorgänger vor Nachfolgern kommen. `rest` enthält, was an einem Zyklus hängt. */
function topological(graph: Map<string, Map<string, number>>) {
  const open = new Map([...graph].map(([id, predecessors]) => [id, predecessors.size]));
  const successors = new Map<string, string[]>();
  for (const [id, predecessors] of graph) {
    for (const source of predecessors.keys()) {
      successors.set(source, [...(successors.get(source) ?? []), id]);
    }
  }
  const order = [...graph.keys()].filter((id) => open.get(id) === 0);
  for (let i = 0; i < order.length; i++) {
    for (const next of successors.get(order[i]!) ?? []) {
      open.set(next, open.get(next)! - 1);
      if (open.get(next) === 0) order.push(next);
    }
  }
  const done = new Set(order);
  return { order, rest: [...graph.keys()].filter((id) => !done.has(id)) };
}

export const hasCycle = (state: State): boolean =>
  topological(leafGraph(state, allLeaves(state))).rest.length > 0;

function planLeaf(state: State, leaf: Position, earliest: number): Omit<Span, "cycle"> {
  const duration = leaf.durationDays ?? 0;
  const actualStart = leaf.actualStart ? toDay(leaf.actualStart) : null;
  const constraints = ancestry(state, leaf).flatMap((p) => (p.earliestStart ? [toDay(p.earliestStart)] : []));
  const planned = Math.max(earliest, ...constraints);
  if (leaf.actualEnd) {
    const end = toDay(leaf.actualEnd);
    const start = actualStart ?? Math.min(planned, end - Math.max(duration - 1, 0));
    return { start, endExclusive: end + 1 };
  }
  const start = actualStart ?? planned;
  return { start, endExclusive: start + duration };
}

const toPlan = ({ start, endExclusive, cycle }: Span): Plan => ({
  start: fromDay(start),
  end: fromDay(Math.max(start, endExclusive - 1)),
  days: endExclusive - start,
  cycle,
});

/** Termine aller sichtbaren Positionen. Ohne Projektstart ist nichts planbar. */
export function schedule(state: State): Map<string, Plan> {
  const plans = new Map<string, Plan>();
  if (!state.project.startDate) return plans;
  const projectStart = toDay(state.project.startDate);
  const leaves = allLeaves(state);
  const graph = leafGraph(state, leaves);
  const { order, rest } = topological(graph);
  const unresolved = new Set(rest);
  const spans = new Map<string, Span>();

  for (const id of [...order, ...rest]) {
    let earliest = projectStart;
    for (const [source, lag] of graph.get(id)!) {
      const span = spans.get(source);
      if (span) earliest = Math.max(earliest, span.endExclusive + lag);
    }
    spans.set(id, { ...planLeaf(state, state.positions.get(id)!, earliest), cycle: unresolved.has(id) });
  }

  const span = (position: Position): Span => {
    const children = activeChildren(state, position.id);
    const result =
      children.length === 0
        ? spans.get(position.id)!
        : children.map(span).reduce((all, child) => ({
            start: Math.min(all.start, child.start),
            endExclusive: Math.max(all.endExclusive, child.endExclusive),
            cycle: all.cycle || child.cycle,
          }));
    plans.set(position.id, toPlan(result));
    return result;
  };
  for (const root of activeChildren(state, null)) span(root);
  return plans;
}
