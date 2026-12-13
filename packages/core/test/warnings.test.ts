import { describe, expect, it } from "vitest";
import { type Document, initialState, type Mail } from "../src/state.ts";
import { warnings } from "../src/warnings.ts";

const document = (id: string, changes: Partial<Document> = {}): Document => ({
  id,
  title: id,
  date: "2027-05-01",
  description: "",
  positionIds: [],
  fileHash: id,
  plan: false,
  versions: [],
  archived: false,
  ...changes,
});

const mail = (hash: string, from: string, to: string[]): Mail => ({
  hash,
  messageId: null,
  inReplyTo: null,
  references: [],
  from,
  to,
  cc: [],
  subject: hash,
  sentAt: null,
});

describe("Warnungen", () => {
  it("meldet jede Adresse ohne Kontakt einmal, mit ihren E-Mails", () => {
    const state = initialState();
    state.contacts.set("1", {
      id: "1",
      name: "Fensterwerk",
      contactPerson: "",
      phones: [],
      emails: ["Info@Fensterwerk.example"],
      note: "",
      client: false,
      archived: true,
    });
    state.documents.set("a", document("a"));
    state.documents.set("b", document("b", { date: "2027-05-03" }));
    state.documents.set("alt", document("alt", { archived: true }));
    state.mails.set("a", mail("a", "Eva <info@fensterwerk.example>", ["bau@muster.example"]));
    state.mails.set("b", mail("b", "Familie Muster <bau@muster.example>", ["info@fensterwerk.example"]));
    state.mails.set("alt", mail("alt", "weg@example.de", []));

    expect(warnings(state)).toEqual([
      {
        regel: "adresse_ohne_kontakt",
        adresse: "bau@muster.example",
        name: "Familie Muster",
        mails: [
          { dokumentId: "b", titel: "b", datum: "2027-05-03" },
          { dokumentId: "a", titel: "a", datum: "2027-05-01" },
        ],
      },
    ]);
  });
});
