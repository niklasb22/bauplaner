import { describe, expect, it } from "vitest";
import { mailThreads, splitQuote } from "../src/mail.ts";
import type { Mail } from "../src/state.ts";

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
