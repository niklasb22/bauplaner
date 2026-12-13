import { expect, test } from "@playwright/test";

test("Die Einstellungen zeigen Einträge und Speichernutzung", async ({ page, request }, info) => {
  const response = await request.post("/api/befehle/kontakt_anlegen", {
    data: { name: `Statistik ${info.project.name}` },
  });
  expect(response.ok(), await response.text()).toBe(true);

  await page.goto("/einstellungen");
  const card = page.getByRole("region", { name: "Statistik" });
  await expect(card.getByRole("row", { name: /^Kontakte [1-9]/ })).toBeVisible();
  await expect(card.getByRole("row", { name: /^Datenbank .* (KB|MB)$/ })).toBeVisible();
  await expect(card.getByRole("row", { name: /^Gesamt / })).toBeVisible();
  // Die Tabellen passen auch aufs Handy.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await card.screenshot({ path: info.outputPath("statistik.png") });
});
