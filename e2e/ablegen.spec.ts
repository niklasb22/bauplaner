import { expect, type Locator, type Page, test } from "@playwright/test";

const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF";

/** Zieht eine Datei auf ein Element und lässt sie dort los, so wie aus dem Dateimanager. */
async function drop(page: Page, target: Locator, name: string, type: string, content: string) {
  const dataTransfer = await page.evaluateHandle(
    ([name, type, content]) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([content], name, { type }));
      return transfer;
    },
    [name, type, content] as const,
  );
  await target.dispatchEvent("dragover", { dataTransfer });
  await target.dispatchEvent("drop", { dataTransfer });
}

test("Rechnungen unter Dokumente ablegen, wiederfinden und archivieren @mobil", async ({
  page,
  request,
}, info) => {
  const company = `Belegbau ${info.project.name}`;
  const response = await request.post("/api/befehle/kontakt_anlegen", { data: { name: company } });
  expect(response.ok()).toBe(true);
  const content = `${PDF}\n% ${company}`;
  await page.goto("/dokumente");
  const heading = page.getByRole("heading", { name: "Dokumente" });
  const filter = page.getByRole("radiogroup");
  await expect(filter.getByText("Chats", { exact: true })).toBeInViewport();
  await filter.getByText("Rechnungen", { exact: true }).click();
  await drop(page, heading, "abschlag.pdf", "application/pdf", content);
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("abschlag.pdf")).toBeVisible();
  await drawer.getByRole("combobox", { name: "Rechnungssteller" }).click();
  await page.getByRole("option", { name: company }).click();
  await drawer.getByLabel("Betrag (brutto)").fill("400");
  await drawer.getByLabel("Rechnungsnummer").fill("AB-123");
  await drawer.getByRole("button", { name: "Speichern" }).click();
  await expect(drawer.getByRole("button", { name: "Archivieren" })).toBeVisible();
  const id = new URL(page.url()).searchParams.get("rechnung");
  await page.goto(`/kosten?rechnung=${id}`);
  await expect(drawer.getByLabel("Rechnungsnummer")).toHaveValue("AB-123");
  await page.goto("/dokumente");
  const row = page.getByRole("button", { name: new RegExp(`${company} AB-123`) });
  await expect(row).toBeVisible();
  await filter.getByText("Rechnungen", { exact: true }).click();
  const search = page.getByRole("textbox", { name: "Suchen", exact: true });
  await search.fill("nicht-vorhanden");
  await expect(row).toBeHidden();
  await search.fill("abschlag.pdf");
  await expect(row).toBeVisible();
  await drop(page, heading, "kopie.pdf", "application/pdf", content);
  await drawer.getByRole("button", { name: /Öffnen: Rechnung/ }).click();
  await expect(drawer.getByLabel("Rechnungsnummer")).toHaveValue("AB-123");
  await drawer.getByRole("button", { name: "Archivieren" }).click();
  await expect(drawer.getByRole("button", { name: "Wiederherstellen" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(row).toBeHidden();
  await page.getByRole("switch", { name: "Archivierte anzeigen" }).click();
  await expect(row).toContainText("archiviert");
  await row.click();
  await drawer.getByRole("button", { name: "Wiederherstellen" }).click();
  await expect(drawer.getByRole("button", { name: "Archivieren" })).toBeVisible();
});

test("Dateien lassen sich hineinziehen", async ({ page, request }, info) => {
  const suffix = info.project.name;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id: string }>;
  };
  const dialog = page.getByRole("dialog");
  // Jeder Durchlauf braucht eigene Inhalte, sonst gäbe es dieselbe Datei schon.
  const pdf = (name: string) => `${PDF}\n% ${name} ${suffix}`;

  await page.goto("/dokumente");
  const documents = page.getByRole("heading", { name: "Dokumente" });
  await drop(page, documents, `Gezogen ${suffix}.pdf`, "application/pdf", pdf("dokument"));
  await expect(dialog.getByLabel("Titel")).toHaveValue(`Gezogen ${suffix}`);

  await page.goto("/plaene");
  const plans = page.getByRole("heading", { name: "Pläne" });
  await drop(page, plans, "liste.txt", "text/plain", "kein Plan");
  await expect(page.getByText("Hier bitte ein PDF oder Bild ablegen.")).toBeVisible();
  await drop(page, plans, `Schnitt ${suffix}.pdf`, "application/pdf", pdf("plan"));
  await expect(dialog.getByLabel("Titel")).toHaveValue(`Schnitt ${suffix}`);

  // Neue Fassung: auf die Liste der Fassungen.
  await drop(
    page,
    dialog.getByRole("heading", { name: "Fassungen" }),
    "neu.pdf",
    "application/pdf",
    pdf("2"),
  );
  await dialog.getByLabel("Was hat sich geändert?").fill("Tür versetzt");
  await dialog.getByRole("button", { name: "Fassung ablegen" }).click();
  await expect(dialog.getByText("Fassung 2", { exact: false }).first()).toBeVisible();

  const contact = await run("kontakt_anlegen", { name: `Ablage ${suffix}` });
  const invoice = await run("rechnung_erfassen", { kontakt: contact.id, betrag: 10, status: "erwartet" });
  await page.goto(`/kosten?rechnung=${invoice.id}`);
  await drop(page, dialog.getByText("Noch keine Datei."), "beleg.pdf", "application/pdf", pdf("rechnung"));
  await expect(dialog.getByText("beleg.pdf")).toBeVisible();

  const day = `2027-07-0${["desktop", "iphone"].indexOf(suffix) + 1}`;
  await page.goto(`/tagebuch/${day}`);
  const editor = page.getByRole("textbox", { name: "Eintrag" });
  // Auch neben dem Textfeld, auf den Knöpfen darunter.
  await drop(
    page,
    page.getByRole("button", { name: "Datei anhängen" }),
    `Maße ${suffix}.txt`,
    "text/plain",
    `3 m ${suffix}`,
  );
  await expect(editor).toContainText(`[Maße ${suffix}]`);
  await drop(page, editor, `Skizze ${suffix}.txt`, "text/plain", `4 m ${suffix}`);
  await expect(editor).toContainText(`[Skizze ${suffix}]`);
  // Einmal abgelegt, einmal angehängt.
  expect(((await editor.textContent()) ?? "").split(`[Skizze ${suffix}]`)).toHaveLength(2);

  // Daneben fallen gelassen öffnet der Browser die Datei nicht.
  const blocked = await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["x"], "daneben.txt"));
    const event = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer });
    return !document.querySelector("header")!.dispatchEvent(event);
  });
  expect(blocked).toBe(true);
});
