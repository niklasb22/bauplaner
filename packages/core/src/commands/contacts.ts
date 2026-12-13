import { z } from "zod";
import { DomainError } from "../errors.ts";
import type { EventData } from "../events.ts";
import { type Command, defineCommand } from "../registry.ts";
import type { Contact, State } from "../state.ts";
import { contactNameTaken, resolveContact } from "../tree.ts";
import { contactRef, expectedVersion } from "./shared.ts";

const stream = (contactId: string) => `contact-${contactId}`;
const text = z.string().trim().max(500);
/** Ein Eintrag oder mehrere. Leere Einträge fallen weg. */
const entries = (description: string) =>
  z
    .union([text, z.array(text).max(20)])
    .optional()
    .describe(description);
const fields = {
  ansprechpartner: text.optional(),
  telefon: entries("Telefonnummern, z. B. ['0170 123456', '030 98765 (Büro)']. Ersetzt die bisherigen."),
  email: entries("E-Mail-Adressen, z. B. ['info@mueller-bau.de']. Ersetzt die bisherigen."),
  notiz: z.string().max(5000).optional(),
  bauherr: z
    .boolean()
    .optional()
    .describe("Bauherr: E-Mails werden diesem Kontakt nicht über seine Adresse zugeordnet"),
};
const nameField = z.string().trim().min(1).max(200);

/** Liste ohne leere und doppelte Einträge; E-Mail-Adressen ohne Beachtung der Groß-/Kleinschreibung. */
function list(value: string | string[] | undefined, fold = (s: string) => s): string[] | undefined {
  if (value === undefined) return undefined;
  const seen = new Set<string>();
  return (Array.isArray(value) ? value : [value]).filter((entry) => {
    const key = fold(entry);
    if (!entry || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
const lower = (s: string) => s.toLowerCase();

function assertFreeName(state: State, name: string, exceptId?: string) {
  if (contactNameTaken(state, name, exceptId)) {
    throw new DomainError("ungueltig", `Es gibt schon einen Kontakt namens „${name}“.`);
  }
}

type ContactChanges = Omit<EventData<"ContactChanged">, "contactId">;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Nur die Felder, die sich wirklich ändern. */
const changesOf = (contact: Contact, wanted: ContactChanges): ContactChanges =>
  Object.fromEntries(
    Object.entries(wanted).filter(([k, v]) => v !== undefined && !same(v, contact[k as keyof Contact])),
  );

/** Was der bleibende Kontakt vom aufgehenden übernimmt. Nichts geht verloren. */
function mergedFields(into: Contact, from: Contact): ContactChanges {
  const notes = [into.note, from.note].filter(Boolean);
  if (into.contactPerson && from.contactPerson && into.contactPerson !== from.contactPerson) {
    notes.push(`Ansprechpartner bei „${from.name}“: ${from.contactPerson}`);
  }
  return {
    contactPerson: into.contactPerson || from.contactPerson,
    phones: list([...into.phones, ...from.phones]),
    emails: list([...into.emails, ...from.emails], lower),
    note: [...new Set(notes)].join("\n\n"),
    client: into.client || from.client,
  };
}

export const contactCommands: Command[] = [
  defineCommand({
    name: "kontakt_anlegen",
    title: "Kontakt anlegen",
    description:
      "Legt eine Firma oder Person an. Beispiel: name 'Müller Bau', telefon ['0170 123456'], email ['info@mueller-bau.de'].",
    input: z.object({ name: nameField, ...fields }),
    handle(state, input, { newId }) {
      assertFreeName(state, input.name);
      const contactId = newId();
      return [
        {
          streamId: stream(contactId),
          type: "ContactCreated",
          data: {
            contactId,
            name: input.name,
            contactPerson: input.ansprechpartner ?? "",
            phones: list(input.telefon) ?? [],
            emails: list(input.email, lower) ?? [],
            note: input.notiz ?? "",
            ...(input.bauherr && { client: true }),
          },
        },
      ];
    },
  }),
  defineCommand({
    name: "kontakt_aendern",
    title: "Kontakt ändern",
    description: "Ändert Felder eines Kontakts. Telefon und E-Mail ersetzen jeweils die ganze Liste.",
    input: z.object({
      kontakt: contactRef,
      name: nameField.optional(),
      ...fields,
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const contact = resolveContact(state, input.kontakt);
      const changes = changesOf(contact, {
        name: input.name,
        contactPerson: input.ansprechpartner,
        phones: list(input.telefon),
        emails: list(input.email, lower),
        note: input.notiz,
        client: input.bauherr,
      });
      if (Object.keys(changes).length === 0) return [];
      if (changes.name !== undefined) assertFreeName(state, changes.name, contact.id);
      return [
        {
          streamId: stream(contact.id),
          type: "ContactChanged",
          data: { contactId: contact.id, ...changes },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "kontakte_zusammenfuehren",
    title: "Kontakte zusammenführen",
    description:
      "Führt zwei Kontakte zu einem zusammen, z. B. wenn dieselbe Firma doppelt angelegt wurde. Der Kontakt " +
      "'aufloesen' geht in 'kontakt' auf: Telefonnummern, E-Mail-Adressen und Notiz kommen dazu, Positionen, " +
      "Angebote, Rechnungen, Gesprächsnotizen und Tagebuchfelder zeigen danach auf 'kontakt'. Name und " +
      "Ansprechpartner von 'kontakt' bleiben. Lässt sich nicht rückgängig machen.",
    input: z.object({
      kontakt: contactRef.describe("Der Kontakt, der bleibt"),
      aufloesen: contactRef.describe("Der Kontakt, der darin aufgeht und danach nicht mehr existiert"),
      erwarteteVersion: expectedVersion.describe("Version des bleibenden Kontakts"),
    }),
    handle(state, input) {
      const into = resolveContact(state, input.kontakt);
      const from = resolveContact(state, input.aufloesen, { includeArchived: true });
      if (into.id === from.id) {
        throw new DomainError("ungueltig", "Ein Kontakt lässt sich nicht mit sich selbst zusammenführen.");
      }
      const changes = changesOf(into, mergedFields(into, from));
      return [
        ...(Object.keys(changes).length > 0
          ? [
              {
                streamId: stream(into.id),
                type: "ContactChanged" as const,
                data: { contactId: into.id, ...changes },
                expectedVersion: input.erwarteteVersion,
              },
            ]
          : []),
        {
          streamId: stream(from.id),
          type: "ContactMerged",
          data: { contactId: from.id, intoId: into.id },
        },
      ];
    },
  }),
  defineCommand({
    name: "kontakt_archivieren",
    title: "Kontakt archivieren",
    description: "Blendet einen Kontakt in der Auswahl aus. Verweise bleiben erhalten.",
    input: z.object({ kontakt: contactRef, erwarteteVersion: expectedVersion }),
    handle(state, input) {
      const contact = resolveContact(state, input.kontakt);
      return [
        {
          streamId: stream(contact.id),
          type: "ContactArchived",
          data: { contactId: contact.id },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
  defineCommand({
    name: "kontakt_wiederherstellen",
    title: "Kontakt wiederherstellen",
    description: "Holt einen archivierten Kontakt zurück.",
    input: z.object({ kontakt: contactRef, erwarteteVersion: expectedVersion }),
    handle(state, input) {
      const contact = resolveContact(state, input.kontakt, { includeArchived: true });
      if (!contact.archived) return [];
      assertFreeName(state, contact.name, contact.id);
      return [
        {
          streamId: stream(contact.id),
          type: "ContactRestored",
          data: { contactId: contact.id },
          expectedVersion: input.erwarteteVersion,
        },
      ];
    },
  }),
];
