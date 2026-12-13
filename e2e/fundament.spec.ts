import { expect, test } from "@playwright/test";

test("Projekt ändern, Konflikt erkennen, Backup einspielen", async ({ page, request }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/einstellungen");

  const name = page.getByLabel("Projektname");
  const save = page.getByRole("button", { name: "Speichern" });
  const header = page.locator("header");
  const first = `Haus ${info.project.name}`;
  await name.fill(first);
  const start = page.getByLabel("Projektstart");
  const date = info.project.name === "desktop" ? "01.03.2027" : "15.04.2027";
  await start.fill(date);
  await start.press("Tab");
  await expect(start).toHaveValue(date);
  await save.click();
  await expect(save).toBeDisabled();
  await expect(header).toContainText(first);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Backup herunterladen" }).click();
  const backup = info.outputPath("backup.zip");
  await (await downloadPromise).saveAs(backup);

  // Während der Nutzer tippt, ändert jemand anderes (z. B. das LLM) den Namen.
  const foreign = `Fremd ${info.project.name}`;
  await name.fill("Meine Eingabe");
  await request.post("/api/befehle/einstellungen_aendern", { data: { name: foreign } });
  await expect(header).toContainText(foreign);
  await save.click();
  await expect(page.getByText("Zwischenzeitlich geändert")).toBeVisible();
  await page.getByRole("button", { name: "Eingaben verwerfen und neu laden" }).click();
  await expect(name).toHaveValue(foreign);

  await page.locator('input[type="file"]').setInputFiles(backup);
  await page.getByRole("button", { name: "Einspielen", exact: true }).click();
  await expect(page.getByText(/Wiederhergestellt/)).toBeVisible();
  await expect(name).toHaveValue(first);
  await expect(page.getByRole("region", { name: "Version" })).toContainText(/[0-9a-f]{10}/);
  expect(errors).toEqual([]);
});
