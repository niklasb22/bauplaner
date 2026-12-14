import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chatParticipants, chatPreview, isChatOf, parseWhatsAppChat } from "../src/chat.ts";
import type { Contact } from "../src/state.ts";

const sample = readFileSync(new URL("../../../fixtures/chats/whatsapp-beispiel.md", import.meta.url), "utf8");

describe("WhatsApp-Export", () => {
  it("liest Tage, Absender, Hinweise, Anhänge und Zitate", () => {
    const chat = parseWhatsAppChat(sample)!;
    expect(chat.title).toBe("Eva Holzer");
    expect(chat.exportedAt).toBe("2026-12-14T06:06");
    expect(chat.messages.map((m) => [m.date, m.time, m.from, m.me])).toEqual([
      ["2026-10-31", "14:48", null, false],
      ["2026-10-31", "14:48", "Eva Holzer", false],
      ["2026-10-31", "14:50", "Du", true],
      ["2026-11-30", "18:53", "Eva Holzer", false],
      ["2026-12-05", "14:45", "Eva Holzer", false],
      ["2026-12-05", "14:45", "Eva Holzer", false],
      ["2026-12-05", "14:48", "Du", true],
      ["2026-12-05", "14:52", "Eva Holzer", false],
    ]);
    const [system, hello, , long, file, caption, , reply] = chat.messages;
    expect(system!.text).toMatch(/^Nachrichten und Anrufe .* erfahren\.$/);
    expect(hello!.text).toBe(
      "hallo,\ndarf ich auf eurem Grundstück einen Werbebanner platzieren?🏗️\n\nlg Eva😁",
    );
    // Der Trennstrich vor dem nächsten Tag gehört nicht zur Nachricht, Leerzeilen darin schon.
    expect(long!.text.endsWith("Liebe Grüße \n\nEva")).toBe(true);
    expect(file).toMatchObject({ attachment: "Dokument", text: "261205 Zimmererarbeiten Neu.pdf" });
    expect(caption).toMatchObject({
      attachment: "Dokument",
      text: expect.stringMatching(/^Hallo, Angebote/),
    });
    expect(reply!.quote).toEqual({
      from: "Du",
      text: expect.stringMatching(/^Hi,\nne aktuell .* ab dem 10\.01\.$/s),
    });
    expect(reply!.text).toBe("krieg ich alles geregelt, \nich kümmere mich darum.");
    expect(chatParticipants(chat)).toEqual(["Eva Holzer"]);
    expect(chatPreview(chat.messages.slice(0, 3), 60)).toBe(
      "Eva Holzer: hallo, darf ich auf eurem Grundstück einen Werb…",
    );
  });

  it("erkennt anderes nicht als Chat", () => {
    expect(parseWhatsAppChat("# Notizen\n\nnichts")).toBeNull();
    expect(parseWhatsAppChat("")).toBeNull();
  });

  it("ordnet Kontakte über Name, Ansprechpartner oder Nummer zu", () => {
    const chat = { title: "+49 170 1234567", messages: [] };
    const contact = (data: Partial<Contact>): Contact => ({
      id: "k",
      name: "Holzbau Nord",
      contactPerson: "",
      phones: [],
      emails: [],
      note: "",
      client: false,
      archived: false,
      ...data,
    });
    expect(isChatOf(contact({ phones: ["0170 / 123 45 67"] }), chat)).toBe(true);
    expect(isChatOf(contact({}), chat)).toBe(false);
    expect(isChatOf(contact({ contactPerson: "eva holzer" }), { title: "Eva Holzer", messages: [] })).toBe(
      true,
    );
  });
});
