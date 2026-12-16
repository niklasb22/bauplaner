import { expect, test } from "@playwright/test";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test(
  "Tageseintrag mit Foto, Wetter, Verweis und Gesprächsnotiz",
  { tag: "@mobil" },
  async ({ page, request }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const suffix = info.project.name;
    // Jedes Gerät bekommt einen eigenen Tag, beide teilen sich den Datenbestand.
    const date = suffix === "desktop" ? "2026-05-04" : "2026-05-06";
    const run = async (name: string, data: object) =>
      expect((await request.post(`/api/befehle/${name}`, { data })).ok()).toBe(true);
    const position = `Estrich ${suffix}`;
    const field = `Helfer ${suffix}`;
    await run("position_anlegen", { name: position });
    await run("feld_anlegen", { bezeichnung: field, typ: "zahl" });

    await page.goto("/einstellungen");
    await page.getByLabel("Ort suchen").fill("Testort");
    await page.getByRole("button", { name: "Suchen", exact: true }).click();
    await page.getByRole("button", { name: "Testort, Testland" }).click();
    await expect(page.getByText("Testort (52.400, 13.100)")).toBeVisible();

    await page.goto("/");
    await page.getByRole("button", { name: "Heute eintragen" }).click();
    await expect(page.getByRole("textbox", { name: "Eintrag" })).toBeVisible();

    await page.goto(`/tagebuch/${date}`);
    const editor = page.getByRole("textbox", { name: "Eintrag" });
    await editor.click();
    await page.keyboard.type("Heute gegossen: @Estr");
    await page.getByRole("option", { name: new RegExp(position) }).click();

    // Ungespeicherte Eingaben überstehen das Neuladen.
    await page.reload();
    await expect(page.getByText("Ungespeicherte Eingaben wiederhergestellt.")).toBeVisible();
    await expect(editor).toContainText(`Heute gegossen: [${position}]`);

    await editor.click();
    await page.keyboard.press("Control+End");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Bilder wählen" }).click();
    await (await chooser).setFiles({ name: "decke.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("dialog").getByRole("button", { name: "Verkleinert" }).click();
    await expect(editor).toContainText("![decke.png]");
    await page.getByRole("textbox", { name: field }).fill("3");
    await page.screenshot({ path: info.outputPath("schreiben.png"), fullPage: true });
    await page.getByRole("button", { name: "Speichern" }).click();

    // Nach dem Speichern: Lesemodus mit Verweis, Bild, Feld und nachgeladenem Wetter.
    await expect(page.getByRole("link", { name: position })).toBeVisible();
    await expect(page.getByRole("img", { name: "decke.png" })).toBeVisible();
    await expect(page.getByText(`${field}: 3`)).toBeVisible();
    await expect(page.getByRole("region", { name: "Wetter" })).toContainText("Regen");
    await expect(page.getByRole("region", { name: "Wetter" }).locator("[data-wetter=regen]")).toBeVisible();
    await expect(page.getByText("Ungespeicherte Eingaben")).toHaveCount(0);

    await page.getByRole("button", { name: "Neue Notiz" }).click();
    const drawer = page.getByRole("dialog");
    await drawer.getByLabel("Titel").fill(`Bauleitung ${suffix}`);
    await drawer.getByRole("textbox", { name: "Notiztext" }).fill("Trocknet drei Wochen.");
    await drawer.getByRole("button", { name: "Speichern" }).click();
    await expect(drawer).toContainText("Trocknet drei Wochen.");
    await expect(drawer.getByLabel("Titel")).toHaveCount(0);
    await drawer.locator("header button").click();
    await expect(drawer).toBeHidden();
    await page.screenshot({ path: info.outputPath("lesen.png"), fullPage: true });

    await page.getByRole("link", { name: "← Alle Tage" }).click();
    await page.getByRole("button", { name: "Kalender" }).click();
    await page.screenshot({ path: info.outputPath("tage.png"), fullPage: true });
    await page.getByLabel("Tagebuch durchsuchen").fill("trocknet");
    await page.getByRole("button", { name: new RegExp(`Bauleitung ${suffix}.*Trocknet`) }).click();
    await expect(page.getByRole("dialog")).toContainText("Trocknet drei Wochen.");
    await page.getByRole("dialog").locator("header button").click();

    // Vom Verweis zur Position und über "Erwähnt im Tagebuch" zurück.
    await page.getByRole("link", { name: position }).click();
    const detail = page.getByRole("dialog");
    await expect(detail.getByText("Erwähnt im Tagebuch")).toBeVisible();
    await detail.getByRole("link", { name: /Tageseintrag/ }).click();
    await expect(page).toHaveURL(new RegExp(`/tagebuch/${date}`));
    expect(errors).toEqual([]);
  },
);
