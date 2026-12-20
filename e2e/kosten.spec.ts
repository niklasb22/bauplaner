import { createRequire } from "node:module";
import path from "node:path";
import { expect, test } from "@playwright/test";

// pdf-lib gehört zum Server-Paket.
const require = createRequire(path.resolve("apps/server/package.json"));
const { PDFDocument } = require("pdf-lib") as typeof import("../apps/server/node_modules/pdf-lib");

async function pdf(text: string) {
  const doc = await PDFDocument.create();
  doc.addPage().drawText(text, { x: 50, y: 700 });
  return Buffer.from(await doc.save());
}

test("Schätzung, Fortschritt und Rechnung ergeben die Prognose im Dashboard", async ({
  page,
  request,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const external: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith("http") && url.hostname !== "127.0.0.1") external.push(r.url());
  });
  const suffix = info.project.name;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id?: string }>;
  };
  const position = `Dachstuhl ${suffix}`;
  const company = `Bau GmbH ${suffix}`;
  const { id } = await run("position_anlegen", { name: position });
  await run("position_aendern", { position: id, fortschritt: 50 });
  await run("kontakt_anlegen", { name: company });

  await page.goto(`/positionen?position=${id}`);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Neue Schätzung").fill("10000");
  await dialog.getByRole("button", { name: "Schätzung übernehmen" }).click();
  await expect(dialog.getByText("10.000,00 €").first()).toBeVisible();
  // Ab der zweiten Schätzung erscheint das Verlaufsdiagramm im Dialog; daran ist die App einmal abgestürzt.
  await dialog.getByLabel("Neue Schätzung").fill("12000");
  await dialog.getByRole("button", { name: "Schätzung übernehmen" }).click();
  await expect(dialog.locator(".recharts-wrapper")).toBeVisible();
  await dialog.getByLabel("Neue Schätzung").fill("10000");
  await dialog.getByRole("button", { name: "Schätzung übernehmen" }).click();
  await expect(dialog.getByRole("row")).toHaveCount(3);

  await page.goto("/kosten?ansicht=rechnungen");
  await page.getByRole("button", { name: "Rechnung erfassen" }).click();
  await dialog.getByRole("combobox", { name: "Rechnungssteller" }).fill("gmbh bau");
  await expect(page.getByRole("option").first()).toHaveText(company);
  await page.getByRole("option", { name: company }).click();
  await dialog.getByLabel("Betrag (brutto)").fill("6000");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "rechnung.pdf",
    mimeType: "application/pdf",
    buffer: await pdf("Rechnung ueber 6000 Euro"),
  });
  await expect(dialog.getByText("rechnung.pdf")).toBeVisible();
  await dialog.getByLabel("Rechnungsnummer").fill("R-1");
  await dialog.getByRole("button", { name: "Position zuordnen" }).click();
  await dialog.getByRole("combobox", { name: "Position 1" }).click();
  await page.getByRole("option", { name: position }).click();
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog.getByRole("button", { name: "Archivieren" })).toBeVisible();

  // Das PDF wird in der App gezeichnet (pdf.js samt Worker).
  await dialog.getByRole("button", { name: "Ansehen" }).click();
  const viewer = page.getByRole("dialog", { name: "rechnung.pdf" });
  await expect(viewer.locator("canvas")).toBeVisible();
  await page.screenshot({ path: info.outputPath("pdf.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();

  await page.goto("/kosten");
  const row = page.getByRole("row", { name: new RegExp(position) }).last();
  await expect(row).toContainText("11.000,00 €");
  await expect(page.getByRole("region", { name: "Offen" })).toContainText("€");
  await expect(page.locator(".recharts-wrapper").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("uebersicht.png"), fullPage: true, animations: "disabled" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: info.outputPath("dunkel.png"), fullPage: true, animations: "disabled" });

  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});
