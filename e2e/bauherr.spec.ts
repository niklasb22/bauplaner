import { expect, test } from "@playwright/test";

test("Der Bauherr lässt sich beim Kontakt ankreuzen", async ({ page }, info) => {
  const name = `Bauherr ${info.project.name}`;
  await page.goto("/kontakte");
  await page.getByRole("button", { name: "Neuer Kontakt" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("checkbox", { name: "Bauherr" }).check();
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog.getByRole("button", { name: "Archivieren" })).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "Bauherr" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: new RegExp(`${name} ?Bauherr`) })).toBeVisible();
});
