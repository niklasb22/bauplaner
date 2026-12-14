import { expect, test } from "@playwright/test";

test("Ein Kontakt hat mehrere Telefonnummern und E-Mail-Adressen", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Eigene Namen je Browser und Wiederholung (--repeat-each), die Daten bleiben über Läufe hinweg.
  const name = `Mehrfach ${info.project.name}${info.repeatEachIndex || ""}`;
  await page.goto("/kontakte");
  await page.getByRole("button", { name: "Neuer Kontakt" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Telefon", { exact: true }).fill("0170 111");
  await dialog.getByRole("button", { name: "Weitere Telefonnummer" }).click();
  await dialog.getByLabel("Telefon 2", { exact: true }).fill("030 222");
  await dialog.getByLabel("E-Mail", { exact: true }).fill("a@mehrfach.example");
  await dialog.getByRole("button", { name: "Weitere E-Mail-Adresse" }).click();
  await dialog.getByLabel("E-Mail 2", { exact: true }).fill("b@mehrfach.example");
  await dialog.getByRole("button", { name: "Weitere E-Mail-Adresse" }).click();
  await dialog.getByLabel("E-Mail 3", { exact: true }).fill("weg@mehrfach.example");
  await dialog.getByRole("button", { name: "E-Mail weg@mehrfach.example entfernen" }).click();
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog.getByRole("button", { name: "Archivieren" })).toBeVisible();
  await page.keyboard.press("Escape");

  const card = page.locator(".mantine-Card-root", { hasText: name });
  await expect(card.getByRole("link", { name: "0170 111", exact: true })).toHaveAttribute(
    "href",
    "tel:0170111",
  );
  await expect(card.getByRole("link", { name: "030 222", exact: true })).toHaveAttribute(
    "href",
    "tel:030222",
  );
  await expect(card.getByRole("link", { name: "b@mehrfach.example" })).toHaveAttribute(
    "href",
    "mailto:b@mehrfach.example",
  );
  await expect(card.getByRole("link")).toHaveCount(5);
  await expect(card.getByRole("link", { name: "WhatsApp an 0170 111" })).toBeVisible();
  // Gesucht wird auch in Nummern und Adressen.
  await page.getByLabel("Suchen").fill("b@mehrfach");
  await expect(page.locator(".mantine-Card-root", { hasText: name })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Zwei Kontakte lassen sich zusammenführen", async ({ page, request }, info) => {
  const suffix = `${info.project.name}${info.repeatEachIndex || ""}`;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const keep = `Bleibt ${suffix}`;
  const gone = `Doppelt ${suffix}`;
  await run("kontakt_anlegen", { name: keep, email: [`keep-${suffix}@gmail.example`] });
  await run("kontakt_anlegen", {
    name: gone,
    email: [`keep-${suffix}@googlemail.example`],
    telefon: ["0170 9"],
  });
  await run("notiz_anlegen", { datum: "2027-03-04", titel: `Treffen ${suffix}`, teilnehmer: [gone] });

  await page.goto("/kontakte");
  await page.getByRole("button", { name: keep }).click();
  const drawer = page.getByRole("dialog").first();
  await drawer.getByRole("button", { name: "Mit anderem Kontakt zusammenführen" }).click();
  const modal = page.getByRole("dialog", { name: "Kontakte zusammenführen" });
  await modal.getByLabel(`Kontakt, der in „${keep}“ aufgeht`).fill(gone);
  await page.getByRole("option", { name: gone }).click();
  await expect(modal).toContainText("lässt sich nicht rückgängig machen");
  await page.screenshot({ path: info.outputPath("zusammenfuehren.png"), animations: "disabled" });
  await modal.getByRole("button", { name: "Zusammenführen" }).click();
  await expect(modal).toBeHidden();

  await expect(drawer.getByLabel("E-Mail 2", { exact: true })).toHaveValue(
    `keep-${suffix}@googlemail.example`,
  );
  await expect(drawer.getByLabel("Telefon", { exact: true })).toHaveValue("0170 9");
  await expect(drawer.getByRole("link", { name: new RegExp(`Treffen ${suffix}`) })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: gone })).toHaveCount(0);
});

test("Handynummern öffnen auch WhatsApp", async ({ page, request }, info) => {
  const suffix = `${info.project.name}${info.repeatEachIndex || ""}`;
  const response = await request.post("/api/befehle/kontakt_anlegen", {
    data: { name: `Mobil ${suffix}`, telefon: ["0171 2345678", "030 123456"] },
  });
  expect(response.ok()).toBe(true);
  await page.goto("/kontakte");
  await page.getByLabel("Suchen").fill(`Mobil ${suffix}`);
  await expect(page.getByRole("link", { name: "WhatsApp an 0171 2345678" })).toHaveAttribute(
    "href",
    "https://wa.me/491712345678",
  );
  // Festnetz hat keinen WhatsApp-Knopf.
  await expect(page.getByRole("link", { name: "WhatsApp an 030 123456" })).toHaveCount(0);
});
