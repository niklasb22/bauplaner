import { expect, test } from "@playwright/test";

test("Zusammenhänge im Graphen finden und öffnen", async ({ page, request }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const suffix = info.project.name;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id: string }>;
  };
  const contact = await run("kontakt_anlegen", { name: `Heizungsbau ${suffix}` });
  await run("position_anlegen", { name: `Wärmepumpe ${suffix}`, kontakt: contact.id });

  await page.goto("/graph");
  await expect(page.locator("canvas")).toBeVisible();
  const search = page.getByRole("combobox", { name: "Im Graphen suchen" });
  await search.fill(`Wärmepumpe ${suffix}`);
  await page.getByRole("option", { name: `Wärmepumpe ${suffix} (Position)` }).click();
  const selection = page.getByRole("region", { name: "Auswahl" });
  await expect(selection).toContainText(`Heizungsbau ${suffix} (Kontakt)`);
  // Die Anordnung braucht einen Moment, bis sie ruhig ist.
  await page.waitForTimeout(2500);
  await page.screenshot({ path: info.outputPath("graph.png"), fullPage: true });

  // Ausgeblendete Arten fehlen auch bei den Verbindungen.
  await page.getByText("Kontakt", { exact: true }).click();
  await expect(selection).toContainText("Keine Verbindungen.");
  await page.getByText("Kontakt", { exact: true }).click();

  await selection.getByRole("button", { name: new RegExp(`Heizungsbau ${suffix}`) }).click();
  await selection.getByRole("link", { name: "Öffnen" }).click();
  await expect(page.getByRole("dialog").getByLabel("Name")).toHaveValue(`Heizungsbau ${suffix}`);
  expect(errors).toEqual([]);
});
