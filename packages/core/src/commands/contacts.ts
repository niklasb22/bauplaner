import { z } from "zod";
import { DomainError } from "../errors.ts";
import { type Command, defineCommand } from "../registry.ts";
import type { State } from "../state.ts";
import { contactNameTaken, resolveContact } from "../tree.ts";
import { contactRef, expectedVersion } from "./shared.ts";

const stream = (contactId: string) => `contact-${contactId}`;
const text = z.string().trim().max(500);
const fields = {
  ansprechpartner: text.optional(),
  telefon: text.optional(),
  email: text.optional(),
  notiz: z.string().max(5000).optional(),
  bauherr: z
    .boolean()
    .optional()
    .describe("Bauherr: E-Mails werden diesem Kontakt nicht über seine Adresse zugeordnet"),
};
const nameField = z.string().trim().min(1).max(200);

function assertFreeName(state: State, name: string, exceptId?: string) {
  if (contactNameTaken(state, name, exceptId)) {
    throw new DomainError("ungueltig", `Es gibt schon einen Kontakt namens „${name}“.`);
  }
}

export const contactCommands: Command[] = [
  defineCommand({
    name: "kontakt_anlegen",
    title: "Kontakt anlegen",
    description: "Legt eine Firma oder Person an. Beispiel: name 'Müller Bau', telefon '0170 123456'.",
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
            phone: input.telefon ?? "",
            email: input.email ?? "",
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
    description: "Ändert Felder eines Kontakts.",
    input: z.object({
      kontakt: contactRef,
      name: nameField.optional(),
      ...fields,
      erwarteteVersion: expectedVersion,
    }),
    handle(state, input) {
      const contact = resolveContact(state, input.kontakt);
      const wanted = {
        name: input.name,
        contactPerson: input.ansprechpartner,
        phone: input.telefon,
        email: input.email,
        note: input.notiz,
        client: input.bauherr,
      };
      const changes = Object.fromEntries(
        Object.entries(wanted).filter(([k, v]) => v !== undefined && v !== contact[k as keyof typeof wanted]),
      ) as Partial<typeof wanted>;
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
