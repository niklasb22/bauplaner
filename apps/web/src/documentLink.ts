import { createContext, useContext } from "react";

/**
 * Die Seite, auf der Dokumente nur in der Seitenleiste aufgehen: ein Tag im Tagebuch oder ein Kontakt.
 * Sonst null.
 */
export const InPlace = createContext<{ datum: string } | { kontakt: string } | null>(null);

/** Linkziel für ein Dokument: wo möglich bleibt man auf der Seite, sonst geht es zu den Dokumenten. */
export function useDocumentLink() {
  const place = useContext(InPlace);
  return (dokument: string) => {
    if (place && "datum" in place) {
      return { to: "/tagebuch/$datum", params: { datum: place.datum }, search: { dokument } } as const;
    }
    if (place) return { to: "/kontakte", search: { kontakt: place.kontakt, dokument } } as const;
    return { to: "/dokumente", search: { dokument } } as const;
  };
}
