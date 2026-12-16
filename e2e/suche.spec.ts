import { createRequire } from "node:module";
import path from "node:path";
import { expect, test } from "@playwright/test";

const require = createRequire(path.resolve("apps/server/package.json"));
const { PDFDocument } = require("pdf-lib") as typeof import("../apps/server/node_modules/pdf-lib");

test(
  "Die Suche findet Kontakte mit Tippfehler und Text in PDFs",
  { tag: "@mobil" },
  async ({ page, request }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const suffix = `${info.project.name}${info.repeatEachIndex || ""}`;
    const run = async (name: string, data: object) => {
      const response = await request.post(`/api/befehle/${name}`, { data });
      expect(response.ok(), await response.text()).toBe(true);
      return response.json() as Promise<{ id: string }>;
    };
    const firm = `Klempnerei Wäßner ${suffix}`;
    await run("kontakt_anlegen", { name: firm });
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText(`Kellerabdichtung nach DIN 18533 ${suffix}`, { x: 50, y: 700 });
    const response = await request.post("/api/dateien", {
      multipart: {
        datei: { name: "lv.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) },
      },
    });
    const { hash } = (await response.json()) as { hash: string };
    const document = await run("dokument_erfassen", { datei: hash, titel: `Leistungsverzeichnis ${suffix}` });

    await page.goto("/");
    await expect(page.getByRole("button", { name: "Suche öffnen" })).toBeVisible();
    // Auf dem Desktop auch mit Strg+K.
    if (info.project.name === "desktop") await page.keyboard.press("Control+K");
    else await page.getByRole("button", { name: "Suche öffnen" }).click();
    const dialog = page.getByRole("dialog", { name: "Suchen" });
    const input = dialog.getByRole("textbox", { name: "Suchbegriff" });
    await input.fill(`wasner ${suffix}`);
    const contact = dialog.getByRole("option", { name: new RegExp(firm) });
    await expect(contact).toBeVisible();
    await expect(contact.locator("mark").first()).toHaveText("Wäßner");
    await input.press("Enter");
    await expect(page).toHaveURL(/\/kontakte\?kontakt=/);
    await expect(page.getByRole("dialog").getByLabel("Name")).toHaveValue(firm);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Suche öffnen" }).click();
    await input.fill(`kelerabdichtung ${suffix}`);
    const hit = dialog.getByRole("option", { name: new RegExp(`Leistungsverzeichnis ${suffix}`) });
    await expect(hit).toContainText("Kellerabdichtung nach DIN 18533");
    await page.screenshot({ path: info.outputPath("suche.png") });
    await hit.click();
    await expect(page).toHaveURL(new RegExp(`/dokumente\\?dokument=${document.id}`));
    expect(errors).toEqual([]);
  },
);
