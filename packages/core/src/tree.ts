import { DomainError } from "./errors.ts";
import { type Contact, type Position, ROOT, type State } from "./state.ts";

export const childrenOf = (state: State, parentId: string | null): Position[] =>
  (state.children.get(parentId ?? ROOT) ?? []).map((id) => state.positions.get(id)!);

export const activeChildren = (state: State, parentId: string | null): Position[] =>
  childrenOf(state, parentId).filter((p) => !p.archived);

/** Die Position selbst und alle übergeordneten, von oben nach unten. */
export function ancestry(state: State, position: Position): Position[] {
  const chain: Position[] = [];
  let current: Position | undefined = position;
  while (current) {
    chain.unshift(current);
    current = current.parentId ? state.positions.get(current.parentId) : undefined;
  }
  return chain;
}

export const isHidden = (state: State, position: Position): boolean =>
  ancestry(state, position).some((p) => p.archived);

export const positionPath = (state: State, position: Position): string =>
  ancestry(state, position)
    .map((p) => p.name)
    .join(" › ");

/** IDs der Position und aller Unterpositionen. */
export function subtreeIds(state: State, id: string): string[] {
  return [id, ...childrenOf(state, id).flatMap((child) => subtreeIds(state, child.id))];
}

export interface Rollup {
  /** Fortschritt in %, ungerundet. */
  progress: number;
  /** Eigene Dauer bzw. Summe der Dauern aller Blätter. Gewicht für den Fortschritt. */
  weight: number;
  /** Aus Unterpositionen berechnet. */
  computed: boolean;
}

/** Fortschritt nach Dauer gewichtet. Ohne jede Dauer zählen alle Unterpositionen gleich. */
export function rollup(state: State, position: Position): Rollup {
  const children = activeChildren(state, position.id);
  if (children.length === 0) {
    return { progress: position.progress, weight: position.durationDays ?? 0, computed: false };
  }
  const parts = children.map((child) => rollup(state, child));
  const weight = parts.reduce((sum, p) => sum + p.weight, 0);
  const progress = weight
    ? parts.reduce((sum, p) => sum + p.progress * p.weight, 0) / weight
    : parts.reduce((sum, p) => sum + p.progress, 0) / parts.length;
  return { progress, weight, computed: true };
}

const fold = (text: string) => text.trim().toLocaleLowerCase("de-DE");

/**
 * Findet eine Position über ID, Name oder Pfad („Rohbau › Mauerwerk EG“, auch mit „>“).
 * Ein Pfad darf oben unvollständig sein.
 */
export function resolvePosition(
  state: State,
  ref: string,
  options: { includeHidden?: boolean } = {},
): Position {
  const candidates = [...state.positions.values()].filter(
    (p) => options.includeHidden || !isHidden(state, p),
  );
  const byId = candidates.find((p) => p.id === ref.trim());
  if (byId) return byId;

  let matches = candidates.filter((p) => fold(p.name) === fold(ref));
  if (matches.length === 0) {
    const segments = ref.split(/[›>]/).map(fold);
    matches = candidates.filter((p) => {
      const tail = ancestry(state, p)
        .map((a) => fold(a.name))
        .slice(-segments.length);
      return tail.length === segments.length && tail.every((name, i) => name === segments[i]);
    });
  }
  if (matches.length === 1) return matches[0]!;
  if (matches.length === 0) throw new DomainError("nicht_gefunden", `Position „${ref}“ nicht gefunden`);
  const list = matches.map((p) => `${positionPath(state, p)} (ID ${p.id})`).join("; ");
  throw new DomainError("ungueltig", `„${ref}“ ist mehrdeutig. Gemeint ist eine von: ${list}`);
}

export function resolveContact(
  state: State,
  ref: string,
  options: { includeArchived?: boolean } = {},
): Contact {
  const candidates = [...state.contacts.values()].filter((c) => options.includeArchived || !c.archived);
  const byId = candidates.find((c) => c.id === ref.trim());
  if (byId) return byId;
  const matches = candidates.filter((c) => fold(c.name) === fold(ref));
  if (matches.length === 1) return matches[0]!;
  if (matches.length === 0) throw new DomainError("nicht_gefunden", `Kontakt „${ref}“ nicht gefunden`);
  const list = matches.map((c) => `${c.name} (ID ${c.id})`).join("; ");
  throw new DomainError("ungueltig", `„${ref}“ ist mehrdeutig. Gemeint ist einer von: ${list}`);
}

/** Ob ein anderer aktiver Kontakt schon so heißt. */
export const contactNameTaken = (state: State, name: string, exceptId?: string): boolean =>
  [...state.contacts.values()].some((c) => !c.archived && c.id !== exceptId && fold(c.name) === fold(name));
