import { expect, test } from "@playwright/test";

test("Aufgabe anlegen, im Tagebuch abhaken", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const title = `Daten an die Bank ${info.project.name}`;
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());

  await page.goto("/aufgaben");
  await page.getByLabel("Neue Aufgabe").fill(title);
  await page.getByLabel("Zieltermin").fill("01.02.2026");
  await page.getByLabel("Zieltermin").press("Tab");
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`${title}.*überfällig seit`) })).toBeVisible();

  // Überfällig steht sie auf der heutigen Seite.
  await page.goto(`/tagebuch/${today}`);
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await expect(page.getByRole("dialog").getByLabel("Titel")).toHaveValue(title);
  await expect(page).toHaveURL(new RegExp(`/tagebuch/${today}\\?aufgabe=`));
  await page.getByRole("dialog").locator(".mantine-Drawer-close").click();

  await page.getByRole("checkbox", { name: `${title} erledigt` }).click();
  await expect(page.getByRole("checkbox", { name: `${title} erledigt` })).toBeChecked();
  await expect(page.getByRole("button", { name: new RegExp(`${title}.*erledigt`) })).toBeVisible();
  await page.screenshot({ path: info.outputPath("aufgaben.png"), animations: "disabled" });
  expect(errors).toEqual([]);
});
