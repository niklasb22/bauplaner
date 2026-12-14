import { describe, expect, it } from "vitest";
import { mailHref, telHref, whatsappHref } from "../src/contactLinks.ts";

describe("Kontaktlinks", () => {
  it("macht aus Rufnummern wählbare Adressen", () => {
    expect(telHref("0170 / 123 45-67")).toBe("tel:01701234567");
    expect(telHref("+49 (0) 30 12345")).toBe("tel:+493012345");
    expect(telHref("(030) 12345")).toBe("tel:03012345");
    expect(telHref("")).toBeNull();
    expect(telHref("folgt")).toBeNull();
  });

  it("öffnet WhatsApp nur für Handynummern", () => {
    expect(whatsappHref("0170 / 123 45-67")).toBe("https://wa.me/491701234567");
    expect(whatsappHref("+49 (0) 152 1234567")).toBe("https://wa.me/491521234567");
    expect(whatsappHref("0049 160 1234567")).toBe("https://wa.me/491601234567");
    expect(whatsappHref("+43 664 1234567")).toBe("https://wa.me/436641234567");
    expect(whatsappHref("030 12345 (Büro)")).toBeNull();
    expect(whatsappHref("12345")).toBeNull();
    expect(whatsappHref("folgt")).toBeNull();
  });

  it("verlinkt nur vollständige E-Mail-Adressen", () => {
    expect(mailHref(" bau@example.de ")).toBe("mailto:bau@example.de");
    expect(mailHref("a@b.de?subject=x")).toBeNull();
    expect(mailHref("über Frau Meier")).toBeNull();
  });
});
