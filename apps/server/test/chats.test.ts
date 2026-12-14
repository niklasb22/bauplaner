import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import type { ContactDetail, DaySummary, DiaryDay, DocumentDetail, DocumentInfo } from "@bauplaner/core";
import { describe, expect, it } from "vitest";
import { openApp, UI } from "./helpers.ts";

const sample = readFileSync(new URL("../../../fixtures/chats/whatsapp-beispiel.md", import.meta.url), "utf8");

describe("WhatsApp-Chats", () => {
  it("erscheinen als Chat, im Tagebuch und beim Kontakt; ein neuerer Export wird neue Fassung", async () => {
    const app = await openApp();
    const run = (name: string, input: object) => app.execute(name, input, UI);
    const upload = (content: string, name = "chat.md") =>
      app.addFile({ stream: Readable.from([Buffer.from(content)]), name, mimeType: "text/markdown" }, UI);
    const contact = run("kontakt_anlegen", { name: "Holzbau Nord", ansprechpartner: "Eva Holzer" }).id!;

    const file = await upload(sample, "WhatsApp Eva.md");
    expect(file.chat).toEqual({ titel: "Eva Holzer" });
    const id = run("dokument_erfassen", { datei: file.hash }).id!;
    const detail = app.query("dokument_lesen", { dokument: id }) as DocumentDetail;
    expect(detail).toMatchObject({ titel: "WhatsApp: Eva Holzer", datum: "2026-12-05" });
    expect(detail.chat).toMatchObject({
      name: "Eva Holzer",
      nachrichten: 7,
      von: "2026-10-31",
      bis: "2026-12-05",
      kontakte: [{ id: contact, name: "Holzbau Nord" }],
    });
    expect(detail.nachrichten).toHaveLength(8);

    // Im Tagebuch an jedem Tag mit Nachrichten.
    const day = app.query("tagebuch_lesen", { datum: "2026-10-31" }) as DiaryDay;
    expect(day.chats).toEqual([
      { dokumentId: id, titel: "WhatsApp: Eva Holzer", nachrichten: expect.any(Array) },
    ]);
    expect(day.chats[0]!.nachrichten.map((m) => m.zeit)).toEqual(["14:48", "14:48", "14:50"]);
    const days = app.query("tagebuch_liste", {}) as DaySummary[];
    expect(days.map((d) => [d.datum, d.chats])).toEqual([
      ["2026-12-05", ["WhatsApp: Eva Holzer"]],
      ["2026-11-30", ["WhatsApp: Eva Holzer"]],
      ["2026-10-31", ["WhatsApp: Eva Holzer"]],
    ]);

    // Beim Kontakt ein Eintrag je Tag.
    const verlauf = (app.query("kontakt_lesen", { kontakt: contact }) as ContactDetail).verlauf;
    expect(verlauf.map((e) => [e.art, e.datum])).toEqual([
      ["chat", "2026-12-05"],
      ["chat", "2026-11-30"],
      ["chat", "2026-10-31"],
    ]);
    expect(verlauf[2]!.detail).toMatch(/^Eva Holzer: hallo, darf ich .* · Du: Ja klar kannst du machen$/);

    // Ein späterer Export desselben Chats ersetzt den bisherigen als neue Fassung.
    const longer = `${sample}\n---\n\n## 12. Dezember 2026\n\n[09:15] **Du:** Gerüst steht, danke!\n`;
    const second = await upload(longer, "WhatsApp Eva neu.md");
    expect(run("dokument_erfassen", { datei: second.hash }).id).toBe(id);
    const updated = app.query("dokument_lesen", { dokument: id }) as DocumentDetail;
    expect(updated.fassungen.map((f) => [f.nummer, f.datum, f.aenderung])).toEqual([
      [1, "2026-12-05", ""],
      [2, "2026-12-12", "Neuer Export"],
    ]);
    expect(updated.nachrichten.at(-1)).toMatchObject({ datum: "2026-12-12", ich: true });
    expect((app.query("dokumente_lesen", {}) as DocumentInfo[]).length).toBe(1);

    // Auch von Hand tauschbar, aber nur gegen einen Chat.
    const other = await upload(`${sample}\n[10:00] **Du:** Nachtrag\n`, "nachtrag.md");
    const text = await upload("kein Chat", "notiz.txt");
    expect(() => run("dokument_neue_fassung", { dokument: id, datei: text.hash })).toThrow("WhatsApp-Export");
    run("dokument_neue_fassung", { dokument: id, datei: other.hash, datum: "2026-12-13" });
    expect((app.query("dokument_lesen", { dokument: id }) as DocumentDetail).nachrichten.at(-1)!.text).toBe(
      "Nachtrag",
    );
  });
});
