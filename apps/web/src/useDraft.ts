import { useEffect, useState } from "react";

/** Vergleichsform, unabhängig von der Reihenfolge der Schlüssel. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

interface Stored<S, D> {
  base: S;
  draft: D;
}

function load<S, D>(key: string | undefined, server: S, toDraft: (s: S) => D): Stored<S, D> | null {
  if (!key) return null;
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "null") as Stored<S, D> | null;
    // Was inzwischen genau so gespeichert ist, braucht nicht wiederhergestellt zu werden.
    return stored && stable(stored.draft) !== stable(toDraft(server)) ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Formularzustand mit Konfliktschutz. `base` ist der Stand, auf dem die Eingaben beruhen. Solange nichts
 * eingegeben wurde, folgt er dem Server. Danach bleibt er stehen, damit eine Änderung von anderswo beim
 * Speichern als Konflikt auffällt.
 *
 * Mit `storageKey` überstehen ungespeicherte Eingaben eine geschlossene Seite oder ein Funkloch.
 */
export function useDraft<S, D extends object>(
  server: S,
  version: (s: S) => number,
  toDraft: (s: S) => D,
  storageKey?: string,
) {
  const [stored] = useState(() => load(storageKey, server, toDraft));
  const [base, setBase] = useState(stored?.base ?? server);
  const [draft, setDraft] = useState(() => stored?.draft ?? toDraft(server));
  const [restored, setRestored] = useState(stored !== null);
  const dirty = stable(draft) !== stable(toDraft(base));

  useEffect(() => {
    if (!storageKey) return;
    try {
      if (dirty) localStorage.setItem(storageKey, JSON.stringify({ base, draft }));
      else localStorage.removeItem(storageKey);
    } catch {
      // Ohne Speicherplatz gibt es eben keinen Zwischenstand.
    }
  }, [storageKey, dirty, base, draft]);

  const reset = (next: S = server) => {
    setBase(next);
    setDraft(toDraft(next));
    setRestored(false);
  };
  // Nach dem eigenen Speichern wird der neue Stand zur Basis, sonst käme beim nächsten Mal ein Konflikt.
  const [saved, setSaved] = useState(false);
  if ((!dirty || saved) && version(server) !== version(base)) {
    reset(server);
    setSaved(false);
  }
  /** Nach erfolgreichem Speichern aufrufen. */
  const accept = (changed: boolean) => (changed ? setSaved(true) : reset(server));
  /** Zwischenstand verwerfen, wenn das Formular gleich verschwindet. */
  const forget = () => storageKey && localStorage.removeItem(storageKey);

  const set = <K extends keyof D>(key: K, value: D[K]) => setDraft((d) => ({ ...d, [key]: value }));
  return { base, draft, dirty, restored, set, reset, accept, forget, version: version(base) };
}

/** Nur die Felder, die sich gegenüber der Basis geändert haben. */
export function changedFields<D extends object>(draft: D, original: D): Partial<D> {
  return Object.fromEntries(
    Object.entries(draft).filter(([key, value]) => stable(value) !== stable(original[key as keyof D])),
  ) as Partial<D>;
}
