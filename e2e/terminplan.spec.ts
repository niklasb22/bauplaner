import { expect, test } from "@playwright/test";

test("Abhängigkeit anlegen, Dauer ändern, Nachfolger im Diagramm sehen", async ({ page, request }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Die App darf keine fremden Server ansprechen (TE-05), auch nicht für Schriften oder Symbole.
  const external: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith("http") && url.hostname !== "127.0.0.1") external.push(r.url());
  });
  const suffix = info.project.name;
  const run = async (name: string, data: object) =>
    expect((await request.post(`/api/befehle/${name}`, { data })).ok()).toBe(true);
  const [dig, slab] = [`Aushub ${suffix}`, `Bodenplatte ${suffix}`];
  await run("einstellungen_aendern", { projektstart: "2027-03-01" });
  await run("position_anlegen", { name: dig, dauerTage: 5 });
  await run("position_anlegen", { name: slab, dauerTage: 3 });

  await page.goto("/terminplan");
  await page.getByText("Liste", { exact: true }).click();
  await page.getByRole("button", { name: new RegExp(slab) }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("Geplant: 01.03.2027 – 03.03.2027")).toBeVisible();
  await drawer.getByRole("combobox", { name: "Vorgänger hinzufügen" }).click();
  await page.getByRole("option", { name: dig }).click();
  await drawer.getByLabel("Wartetage").fill("2");
  await drawer.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(drawer.getByText("Geplant: 08.03.2027 – 10.03.2027")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  // Eine längere Dauer des Vorgängers verschiebt den Nachfolger.
  await page.getByRole("button", { name: new RegExp(`^${dig}`) }).click();
  await drawer.getByLabel("Dauer (Tage)").fill("8");
  await drawer.getByRole("button", { name: "Speichern" }).click();
  await expect(drawer.getByText("Geplant: 01.03.2027 – 08.03.2027")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: new RegExp(slab) })).toContainText("11.03.2027 – 13.03.2027");
  await page.screenshot({ path: info.outputPath("liste.png"), fullPage: true });

  await page.getByText("Diagramm", { exact: true }).click();
  const chart = page.locator(".wx-gantt");
  await expect(chart.getByText(slab).first()).toBeVisible();
  await expect(chart.locator(".wx-bar").first()).toBeVisible();
  await expect(page.locator(".gantt-heute")).toBeVisible();
  await page.screenshot({ path: info.outputPath("diagramm.png"), animations: "disabled" });
  await chart.getByText(slab).first().click();
  await expect(drawer.getByText("Geplant: 11.03.2027 – 13.03.2027")).toBeVisible();

  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});
