import { createContext, useContext } from "react";

/** Der Tag, auf dessen Seite Dokumente nur in der Seitenleiste aufgehen; sonst null. */
export const DiaryDate = createContext<string | null>(null);

/** Linkziel für ein Dokument: im Tagebuch bleibt man auf der Seite, sonst geht es zu den Dokumenten. */
export function useDocumentLink() {
  const datum = useContext(DiaryDate);
  return (dokument: string) =>
    datum
      ? ({ to: "/tagebuch/$datum", params: { datum }, search: { dokument } } as const)
      : ({ to: "/dokumente", search: { dokument } } as const);
}
