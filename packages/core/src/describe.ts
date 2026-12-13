import type { DomainEvent } from "./events.ts";
import type { State } from "./state.ts";

const datum = (iso: string | null) => (iso ? iso.split("-").reverse().join(".") : "nicht gesetzt");

/** Deutscher Satz für die Zeitachse. `before` ist der Zustand vor dem Ereignis. */
export function describeEvent(before: State, event: DomainEvent): string {
  switch (event.type) {
    case "ProjectSettingsChanged": {
      const parts: string[] = [];
      const { name, startDate } = event.data;
      if (name !== undefined) parts.push(`Projektname von „${before.project.name}“ auf „${name}“ geändert`);
      if (startDate !== undefined) {
        parts.push(`Projektstart von ${datum(before.project.startDate)} auf ${datum(startDate)} geändert`);
      }
      return parts.join(", ");
    }
    case "FileStored":
      return `Datei „${event.data.name}“ gespeichert`;
  }
}
