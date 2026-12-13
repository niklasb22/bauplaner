import { expect, test } from "@playwright/test";

test("Wissen als Baum anlegen und mit Positionen verknüpfen", async ({ page, request }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const suffix = info.project.name;
  const position = await (
    await request.post("/api/befehle/position_anlegen", { data: { name: `Technikraum ${suffix}` } })
  ).json();
  const create = async (title: string) => {
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Titel").fill(title);
    await dialog.getByRole("button", { name: "Anlegen" }).click();
    await expect(dialog).toBeHidden();
  };

  await page.goto("/wissen");
  await page.getByRole("button", { name: "Neuer Eintrag" }).click();
  await create(`Heizung ${suffix}`);
  const article = page.getByRole("article");
  const editor = article.getByRole("textbox", { name: "Text" });
  await editor.click();
  await page.keyboard.type(`Lieber eine Wärmepumpe. Platz im @Technikraum ${suffix}`);
  await page.getByRole("option", { name: `Technikraum ${suffix}` }).click();
  await article.getByRole("button", { name: "Speichern" }).click();
  await expect(article.getByRole("link", { name: `Technikraum ${suffix}` })).toBeVisible();

  await article.getByRole("button", { name: "Unterseite" }).click();
  await create(`Pufferspeicher ${suffix}`);
  await expect(article).toContainText(`Heizung ${suffix}`);
  await page.screenshot({ path: info.outputPath("unterseite.png"), fullPage: true });

  // Von der Position zurück zum Wissen.
  await page.goto(`/positionen?position=${position.id}`);
  await page
    .getByRole("dialog")
    .getByRole("link", { name: `Heizung ${suffix}` })
    .click();
  await expect(article).toContainText("Lieber eine Wärmepumpe.");
  await page.screenshot({ path: info.outputPath("seite.png"), fullPage: true });
  expect(errors).toEqual([]);
});
