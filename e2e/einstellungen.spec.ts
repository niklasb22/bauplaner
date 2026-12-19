import { expect, test } from "@playwright/test";

test(
  "Einstellungen: Warnung zu unbekannter Adresse, Statistik",
  { tag: "@mobil" },
  async ({ page, request }, info) => {
    const suffix = info.project.name;
    const address = `neu-${suffix}@example.de`;
    const eml = [
      `Message-ID: <warnung-${suffix}@example.de>`,
      `From: Neue Firma ${suffix} <${address}>`,
      `Subject: Vorstellung ${suffix}`,
      "Date: Mon, 01 Feb 2027 09:00:00 +0100",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Guten Tag.",
    ].join("\r\n");
    const upload = await request.post("/api/dateien", {
      multipart: { datei: { name: "neu.eml", mimeType: "message/rfc822", buffer: Buffer.from(eml) } },
    });
    await request.post("/api/befehle/dokument_erfassen", { data: { datei: (await upload.json()).hash } });

    await page.goto("/einstellungen");
    const warnings = page.getByRole("region", { name: "Warnungen" });
    const entry = warnings.getByRole("alert").filter({ hasText: address });
    await entry.getByRole("link", { name: new RegExp(`Vorstellung ${suffix}`) }).click();
    await expect(page.getByRole("dialog")).toContainText("Guten Tag.");
    await expect(page).toHaveURL(/\/einstellungen\?dokument=/);
    await page.getByRole("dialog").locator(".mantine-Drawer-close").click();

    await entry.getByRole("button", { name: "Als Kontakt anlegen" }).click();
    await expect(entry).toBeHidden();

    // Der neue Kontakt zählt in der Statistik mit.
    const card = page.getByRole("region", { name: "Statistik" });
    await expect(card.getByRole("row", { name: /^Kontakte [1-9]/ })).toBeVisible();
    await expect(card.getByRole("row", { name: /^Datenbank .* (KB|MB)$/ })).toBeVisible();
    await expect(card.getByRole("row", { name: /^Gesamt / })).toBeVisible();
    // Die Tabellen passen auch aufs Handy.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  },
);
