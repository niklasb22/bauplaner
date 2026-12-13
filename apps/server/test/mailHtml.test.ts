import { describe, expect, it } from "vitest";
import { printableMail } from "../src/export/mailHtml.ts";

describe("E-Mail für den Druck", () => {
  it("behält die Formatierung und entfernt alles Ausführbare und Nachgeladene", () => {
    const html = printableMail(
      "<html><head><style>body{display:none}</style></head><body>" +
        '<h1 style="color:#c00">Angebot</h1><p style="position:fixed;font-weight:bold;margin:-50px">Hallo</p>' +
        '<script>alert(1)</script><a href="javascript:alert(1)" onclick="x()">Link</a>' +
        '<img src="https://example.invalid/pixel.gif"><img src="data:image/png;base64,AA==">' +
        '<div style="background-color: url(https://example.invalid/a.png)">x</div></body></html>',
    );
    expect(html).toContain('<div class="mailheading">Angebot</div>');
    expect(html).toContain('<p style="font-weight:bold">Hallo</p>');
    expect(html).toContain("data:image/png");
    for (const bad of ["<style", "<script", "alert", "onclick", "example.invalid", "<h1", "position"]) {
      expect(html).not.toContain(bad);
    }
  });

  it("lässt bei Antworten die Zitate weg", () => {
    const html = '<p>Neu</p><blockquote>alt</blockquote><div class="gmail_quote">älter</div>';
    expect(printableMail(html, { withoutQuotes: true })).toBe("<p>Neu</p>");
    expect(printableMail(html)).toContain("alt");
  });
});
