// Auf dem eigenen Server läuft die App meist über http unter einem Netzwerknamen. Dort sperren Browser
// Funktionen, die unter localhost gehen (z. B. crypto.randomUUID). Das fiele in den anderen Tests nicht auf.
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test } from "@playwright/test";

const require = createRequire(path.resolve("apps/server/package.json"));
const { PDFDocument } = require("pdf-lib") as typeof import("../apps/server/node_modules/pdf-lib");

const HOST = "bauplaner.test";
// Der Name zeigt nur innerhalb dieses Testbrowsers auf den eigenen Rechner. Nur Chromium kennt den Schalter,
// WebKit unter Linux startet mit ihm gar nicht erst.
test.use({
  launchOptions: [
    async ({ browserName, launchOptions }, use) =>
      use(
        browserName === "chromium"
          ? {
              ...launchOptions,
              args: [...(launchOptions.args ?? []), `--host-resolver-rules=MAP ${HOST} 127.0.0.1`],
            }
          : launchOptions,
      ),
    { scope: "worker" },
  ],
});

test("Alle Hauptansichten arbeiten auch ohne gesicherte Verbindung", async ({
  page,
  request,
  baseURL,
}, info) => {
  test.skip(
    !["desktop", "handy"].includes(info.project.name),
    "Die Umleitung des Namens geht nur mit Chromium",
  );
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id?: string }>;
  };
  const doc = await PDFDocument.create();
  doc.addPage();
  const upload = await request.post("/api/dateien", {
    multipart: {
      datei: { name: "netz.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) },
    },
  });
  const { hash } = (await upload.json()) as { hash: string };
  await run("einstellungen_aendern", { projektstart: "2027-03-01" });
  const { id } = await run("position_anlegen", { name: "Netzprobe", dauerTage: 4 });
  await run("schaetzung_setzen", { position: id, betrag: 100 });
  await run("schaetzung_setzen", { position: id, betrag: 200 });
  const contact = await run("kontakt_anlegen", { name: "Netzfirma" });
  const invoice = await run("rechnung_erfassen", { kontakt: contact.id, betrag: 50, datei: hash });

  const origin = baseURL!.replace("127.0.0.1", HOST);
  const dialog = page.getByRole("dialog");
  await page.goto(`${origin}/positionen?position=${id}`);
  await expect(dialog.locator(".recharts-wrapper")).toBeVisible();
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false);

  await page.goto(`${origin}/kosten?ansicht=rechnungen&rechnung=${invoice.id}`);
  await dialog.getByRole("button", { name: "Ansehen" }).click();
  await expect(page.getByRole("dialog", { name: "netz.pdf" }).locator("canvas")).toBeVisible();

  await page.goto(`${origin}/tagebuch/2027-03-20`);
  await page.getByRole("textbox", { name: "Eintrag" }).click();
  await page.keyboard.type("Über das Netzwerk geschrieben");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("button", { name: "Speichern" })).toBeHidden();

  await page.goto(`${origin}/dokumente`);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen" }).click();
  await (await chooser).setFiles({ name: "brief.txt", mimeType: "text/plain", buffer: Buffer.from("Hallo") });
  await expect(dialog.getByLabel("Titel")).toHaveValue("brief");

  await page.goto(`${origin}/plaene`);
  await expect(page.getByRole("button", { name: "Plan hochladen" })).toBeVisible();

  await page.goto(`${origin}/aufgaben`);
  await expect(page.getByRole("button", { name: "Anlegen" })).toBeVisible();

  await page.goto(`${origin}/graph`);
  await expect(page.locator("canvas")).toBeVisible();

  await page.goto(`${origin}/wissen`);
  await expect(page.getByRole("button", { name: "Neuer Eintrag" })).toBeVisible();

  await page.goto(`${origin}/terminplan`);
  await page.getByText("Diagramm", { exact: true }).click();
  await expect(page.locator(".wx-bar").first()).toBeVisible();

  await page.goto(`${origin}/einstellungen`);
  await page.getByRole("button", { name: "Als PDF exportieren…" }).click();
  await dialog.getByRole("button", { name: "Export starten" }).click();
  await expect(page.getByRole("link", { name: "PDF herunterladen" })).toBeVisible({ timeout: 90_000 });

  expect(errors).toEqual([]);
});
