import { describe, expect, it } from "vitest";
import { mailHref, telHref } from "../src/contactLinks.ts";

describe("Kontaktlinks", () => {
  it("macht aus Rufnummern wählbare Adressen", () => {
    expect(telHref("0170 / 123 45-67")).toBe("tel:01701234567");
    expect(telHref("+49 (0) 30 12345")).toBe("tel:+493012345");
    expect(telHref("(030) 12345")).toBe("tel:03012345");
    expect(telHref("")).toBeNull();
    expect(telHref("folgt")).toBeNull();
  });

  it("verlinkt nur vollständige E-Mail-Adressen", () => {
    expect(mailHref(" bau@example.de ")).toBe("mailto:bau@example.de");
    expect(mailHref("a@b.de?subject=x")).toBeNull();
    expect(mailHref("über Frau Meier")).toBeNull();
  });
});
