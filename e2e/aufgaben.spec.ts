import { expect, test } from "@playwright/test";

test(
  "Zahlung abhaken, im Tagebuch finden und die Rechnung wieder öffnen",
  { tag: "@mobil" },
  async ({ page, request }, info) => {
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
    const company = `Zahlungstest ${info.project.name}-${info.retry}`;
    const contact = await request.post("/api/befehle/kontakt_anlegen", { data: { name: company } });
    const pdf = await request.post("/api/dateien", {
      multipart: {
        datei: {
          name: "beleg.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.4\n% Zahlungstest\n%%EOF"),
        },
      },
    });
    const invoice = await request.post("/api/befehle/rechnung_erfassen", {
      data: {
        kontakt: (await contact.json()).id,
        datei: (await pdf.json()).hash,
        nummer: "ZA-77",
        betrag: 321,
        faellig: today,
      },
    });
    expect(invoice.ok(), await invoice.text()).toBe(true);
    const { id } = await invoice.json();
    await page.goto("/aufgaben");
    await page.getByRole("checkbox", { name: /Rechnung bezahlen.*ZA-77/ }).click();
    await expect(page.getByRole("checkbox", { name: /Rechnung bezahlt.*ZA-77/ })).toBeChecked();
    await page.goto(`/tagebuch/${today}`);
    await page.getByRole("button", { name: /Rechnung bezahlt.*ZA-77/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("link", { name: "Rechnung öffnen" }).click();
    await expect(page).toHaveURL(new RegExp(`/kosten\\?rechnung=${id}`));
    await expect(dialog.getByRole("radio", { name: "bezahlt" })).toBeChecked();
    await page.goto(`/tagebuch/${today}`);
    await page.getByRole("checkbox", { name: /Rechnung bezahlt.*ZA-77/ }).click();
    await expect(page.getByRole("checkbox", { name: /Rechnung bezahlen.*ZA-77/ })).not.toBeChecked();
    await page.goto(`/kosten?rechnung=${id}`);
    await expect(dialog.getByRole("radio", { name: "offen" })).toBeChecked();
  },
);

test("Aufgabe anlegen, im Tagebuch abhaken", { tag: "@mobil" }, async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const title = `Daten an die Bank ${info.project.name}`;
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());

  await page.goto("/aufgaben");
  await page.getByLabel("Neue Aufgabe").fill(title);
  await page.getByLabel("Zieltermin").fill("01.02.2026");
  await page.getByLabel("Zieltermin").press("Tab");
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`${title}.*überfällig seit`) })).toBeVisible();

  // Überfällig steht sie auf der heutigen Seite.
  await page.goto(`/tagebuch/${today}`);
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await expect(page.getByRole("dialog").getByLabel("Titel")).toHaveValue(title);
  await expect(page).toHaveURL(new RegExp(`/tagebuch/${today}\\?aufgabe=`));
  await page.getByRole("dialog").locator(".mantine-Drawer-close").click();

  await page.getByRole("checkbox", { name: `${title} erledigt` }).click();
  await expect(page.getByRole("checkbox", { name: `${title} erledigt` })).toBeChecked();
  await expect(page.getByRole("button", { name: new RegExp(`${title}.*erledigt`) })).toBeVisible();
  await page.screenshot({ path: info.outputPath("aufgaben.png"), animations: "disabled" });
  expect(errors).toEqual([]);
});

test("Aufgabe bei der Position anlegen, Kontakt zuordnen, beim Kontakt sehen", async ({
  page,
  request,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const suffix = `${info.project.name}${info.repeatEachIndex || ""}`;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id: string }>;
  };
  const position = await run("position_anlegen", { name: `Gaube ${suffix}` });
  const firm = `Gaubenbau ${suffix}`;
  const contact = await run("kontakt_anlegen", { name: firm });
  const title = `Aufmaß ${suffix}`;

  await page.goto(`/positionen?position=${position.id}`);
  await page.getByLabel("Neue Aufgabe").fill(title);
  await page.getByLabel("Neue Aufgabe").press("Enter");
  await page.getByRole("button", { name: title }).click();

  await expect(page).toHaveURL(/\/aufgaben\?aufgabe=/);
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("combobox", { name: "Position" })).toHaveValue(`Gaube ${suffix}`);
  await drawer.getByRole("combobox", { name: "Kontakt" }).fill(firm);
  await page.getByRole("option", { name: firm, exact: true }).click();
  await drawer.getByRole("button", { name: "Speichern" }).click();
  await expect(drawer.getByRole("button", { name: "Speichern" })).toBeDisabled();
  await drawer.locator(".mantine-Drawer-close").click();
  await expect(page.getByRole("button", { name: `${title} Gaube ${suffix} · ${firm}` })).toBeVisible();

  await page.goto(`/kontakte?kontakt=${contact.id}`);
  await expect(page.getByRole("button", { name: `${title} Gaube ${suffix}` })).toBeVisible();
  await page.getByRole("checkbox", { name: `${title} erledigt` }).click();
  await expect(page.getByRole("button", { name: new RegExp(`${title} erledigt am`) })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Erledigt-Datum nachträglich ändern", async ({ page, request }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const title = `Bauantrag abgeben ${info.project.name}${info.repeatEachIndex || ""}`;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id: string }>;
  };
  const { id } = await run("aufgabe_anlegen", { titel: title });
  await run("aufgabe_erledigen", { aufgabe: id });

  await page.goto(`/aufgaben?aufgabe=${id}`);
  const drawer = page.getByRole("dialog");
  const done = drawer.getByRole("textbox", { name: "Erledigt am" });
  await done.fill("03.03.2026");
  await done.press("Tab");
  await drawer.getByRole("button", { name: "Speichern" }).click();
  await expect(drawer.getByRole("button", { name: "Speichern" })).toBeDisabled();
  await expect(done).toHaveValue("03.03.2026");
  await done.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("erledigt-am.png"), animations: "disabled" });
  await drawer.getByRole("link", { name: "Im Tagebuch am 03.03.2026" }).click();

  await expect(page).toHaveURL(/\/tagebuch\/2026-03-03/);
  await expect(page.getByRole("checkbox", { name: `${title} erledigt` })).toBeChecked();
  expect(errors).toEqual([]);
});
