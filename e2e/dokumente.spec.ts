import { expect, test } from "@playwright/test";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

test("Dokumente hochladen, zuordnen und aus dem Tagebuch darauf verweisen", async ({
  page,
  request,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const suffix = info.project.name;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id: string }>;
  };
  const position = await run("position_anlegen", { name: `Küche ${suffix}` });
  const contact = await run("kontakt_anlegen", { name: `Küchenbau ${suffix}` });
  await run("rechnung_erfassen", {
    kontakt: contact.id,
    betrag: 900,
    status: "erwartet",
    nummer: `K-${suffix}`,
    aufteilung: [{ position: position.id }],
  });

  await page.goto("/dokumente");
  let chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen" }).click();
  await (await chooser).setFiles({ name: `Vertrag ${suffix}.pdf`, mimeType: "application/pdf", buffer: PDF });
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByLabel("Titel")).toHaveValue(`Vertrag ${suffix}`);
  await drawer.getByRole("combobox", { name: "Positionen" }).click();
  await page.getByRole("option", { name: `Küche ${suffix}` }).click();
  await page.keyboard.press("Escape");
  await drawer.getByRole("button", { name: "Speichern" }).click();
  await expect(drawer.getByRole("button", { name: "Speichern" })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("dokument.png") });

  // Im Tagebuch eine Datei anhängen und mit @ auf die Rechnung verweisen.
  const day = `2027-06-0${["desktop", "handy", "iphone", "firefox"].indexOf(suffix) + 1}`;
  await page.goto(`/tagebuch/${day}`);
  const editor = page.getByRole("textbox", { name: "Eintrag" });
  chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Datei anhängen" }).click();
  await (await chooser).setFiles({
    name: `Aufmaß ${suffix}.txt`,
    mimeType: "text/plain",
    buffer: Buffer.from("3,20 m"),
  });
  await expect(editor).toContainText(`[Aufmaß ${suffix}]`);
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(`Siehe @K-${suffix}`);
  await page.getByRole("option", { name: new RegExp(`K-${suffix}`) }).click();
  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(page.getByRole("link", { name: new RegExp(`Rechnung Küchenbau ${suffix}`) })).toBeVisible();
  await page.screenshot({ path: info.outputPath("tag.png"), fullPage: true });
  await page.getByRole("link", { name: `Aufmaß ${suffix}` }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Herunterladen" })).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("Erwähnt im Tagebuch");

  // Bei der Position stehen die zugeordneten Dokumente.
  await page.goto(`/positionen?position=${position.id}`);
  await page
    .getByRole("dialog")
    .getByRole("link", { name: new RegExp(`Vertrag ${suffix}`) })
    .click();
  await expect(page.getByRole("dialog").getByLabel("Titel")).toHaveValue(`Vertrag ${suffix}`);
  expect(errors).toEqual([]);
});
