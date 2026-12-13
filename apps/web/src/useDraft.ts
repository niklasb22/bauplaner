import { useState } from "react";

/**
 * Formularzustand mit Konfliktschutz. `base` ist der Stand, auf dem die Eingaben beruhen. Solange nichts
 * eingegeben wurde, folgt er dem Server. Danach bleibt er stehen, damit eine Änderung von anderswo beim
 * Speichern als Konflikt auffällt.
 */
export function useDraft<S, D extends object>(server: S, version: (s: S) => number, toDraft: (s: S) => D) {
  const [base, setBase] = useState(server);
  const [draft, setDraft] = useState(() => toDraft(server));
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(base));

  const reset = (next: S = server) => {
    setBase(next);
    setDraft(toDraft(next));
  };
  // Nach dem eigenen Speichern wird der neue Stand zur Basis, sonst käme beim nächsten Mal ein Konflikt.
  const [saved, setSaved] = useState(false);
  if ((!dirty || saved) && version(server) !== version(base)) {
    reset(server);
    setSaved(false);
  }
  /** Nach erfolgreichem Speichern aufrufen. */
  const accept = (changed: boolean) => (changed ? setSaved(true) : reset(server));

  const set = <K extends keyof D>(key: K, value: D[K]) => setDraft((d) => ({ ...d, [key]: value }));
  return { base, draft, dirty, set, reset, accept, version: version(base) };
}

/** Nur die Felder, die sich gegenüber der Basis geändert haben. */
export function changedFields<D extends object>(draft: D, original: D): Partial<D> {
  return Object.fromEntries(
    Object.entries(draft).filter(([key, value]) => value !== original[key as keyof D]),
  ) as Partial<D>;
}
