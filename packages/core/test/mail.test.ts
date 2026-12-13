import { describe, expect, it } from "vitest";
import { isContactOf, mailAddresses, mailThreads, splitQuote } from "../src/mail.ts";
import type { Contact, Mail } from "../src/state.ts";

const mail = (hash: string, changes: Partial<Mail>): Mail => ({
  hash,
  messageId: null,
  inReplyTo: null,
  references: [],
  from: "a@example.de",
  to: [],
  cc: [],
  subject: "",
  sentAt: null,
  ...changes,
});

describe("E-Mails", () => {
  it("fasst Antworten zu Verläufen zusammen", () => {
    const threads = mailThreads([
      mail("1", { messageId: "<a>", subject: "Küche" }),
      mail("2", { messageId: "<b>", inReplyTo: "<a>", subject: "Ganz anderer Betreff" }),
      mail("3", { subject: "AW: Küche" }),
      mail("4", { subject: "Angebot" }),
      // Gleicher Betreff ohne „Re:“ ist eine neue Anfrage.
      mail("5", { subject: "Angebot" }),
    ]);
    expect(threads.get("2")).toBe(threads.get("1"));
    expect(threads.get("3")).toBe(threads.get("1"));
    expect(threads.get("5")).not.toBe(threads.get("4"));
    expect(threads.get("4")).not.toBe(threads.get("1"));
  });

  it("trennt zitierte Texte ab, ohne eine reine Weiterleitung zu leeren", () => {
    expect(splitQuote("Passt.\n\nAm 01.04.2027 schrieb Max:\n> Geht Montag?")).toEqual({
      neu: "Passt.",
      zitat: "Am 01.04.2027 schrieb Max:\n> Geht Montag?",
    });
    expect(splitQuote("> nur Zitat").neu).toBe("> nur Zitat");
  });
});

describe("Adressen einer E-Mail", () => {
  it("findet ganze Adressen, egal wie sie geschrieben sind", () => {
    const found = mailAddresses({
      from: "Eva Sommer <Info@Fensterwerk.example>",
      to: ["bau@example.de", "Team: <a@example.de>, <b@example.de>"],
      cc: ["xinfo@a.de"],
    });
    expect([...found].sort()).toEqual([
      "a@example.de",
      "b@example.de",
      "bau@example.de",
      "info@fensterwerk.example",
      "xinfo@a.de",
    ]);
    expect(found.has("info@a.de")).toBe(false);
  });
});

describe("Kontakte einer E-Mail", () => {
  const contact = (emails: string[], client = false): Contact => ({
    id: "1",
    name: "Kontakt",
    contactPerson: "",
    phones: [],
    emails,
    note: "",
    client,
    archived: false,
  });
  const received = mail("x", { from: "Eva <Eva@Bau.example>", cc: ["buero@bau.example"] });

  it("erkennt die Adresse auch mit Namen oder als eine von mehreren", () => {
    expect(isContactOf(contact([" eva@bau.example "]), received)).toBe(true);
    expect(isContactOf(contact(["Eva Bau <EVA@bau.example>"]), received)).toBe(true);
    expect(isContactOf(contact(["info@bau.example", "buero@bau.example"]), received)).toBe(true);
    expect(isContactOf(contact(["info@bau.example"]), received)).toBe(false);
    expect(isContactOf(contact([]), received)).toBe(false);
  });

  it("ordnet dem Bauherrn keine E-Mail zu", () => {
    expect(isContactOf(contact(["eva@bau.example"], true), received)).toBe(false);
  });
});
