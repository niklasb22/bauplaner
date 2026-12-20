import { expect, type Page, test } from "@playwright/test";

const actions = (page: Page, name: string) => page.getByRole("button", { name: `Aktionen für ${name}` });
const row = (page: Page, name: string) => actions(page, name).locator("..");
/** Am Desktop die Seitenleiste, am Handy die Leiste unten, seltene Seiten unter "Mehr". */
const goTo = async (page: Page, label: string) => {
  if (page.viewportSize()!.width >= 768) {
    return page.getByRole("navigation").getByRole("link", { name: label }).click();
  }
  const bar = page.getByRole("contentinfo");
  const link = bar.getByRole("link", { name: label });
  if (await link.isVisible()) return link.click();
  await bar.getByRole("button", { name: "Mehr" }).click();
  await page.getByRole("menuitem", { name: label }).click();
};

async function create(page: Page, name: string, parent?: string) {
  if (parent) {
    await actions(page, parent).click();
    await page.getByRole("menuitem", { name: "Unterposition anlegen" }).click();
  } else {
    await page.getByRole("button", { name: "Position anlegen" }).click();
  }
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Anlegen" }).click();
  await expect(dialog).toBeHidden();
  await expect(actions(page, name)).toBeVisible();
}

async function edit(
  page: Page,
  name: string,
  fill: (dialog: ReturnType<Page["getByRole"]>) => Promise<void>,
) {
  await page.getByRole("button", { name, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await fill(dialog);
  const save = dialog.getByRole("button", { name: "Speichern" });
  await save.click();
  await expect(save).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

test("Verschieben nach filtert Pfade mit Tippfehlern und schließt eigene Unterpositionen aus @mobil", async ({
  page,
  request,
}, info) => {
  const suffix = info.project.name;
  const add = async (name: string, parent?: string) => {
    const res = await request.post("/api/befehle/position_anlegen", {
      data: { name, uebergeordnet: parent },
    });
    expect(res.ok(), await res.text()).toBe(true);
    return (await res.json()).id as string;
  };
  const root = await add(`Außenbereich ${suffix}`);
  const target = await add("Stützmauer", root);
  const name = `Fundament ${suffix}`;
  const source = await add(name);
  await add(`Unterbau ${suffix}`, source);
  await page.goto("/positionen");
  await actions(page, name).click();
  await page.getByRole("menuitem", { name: "Verschieben nach…" }).click();
  const input = page.getByRole("combobox", { name: "Neue übergeordnete Position" });
  await input.click();
  await expect(page.getByRole("option", { name: "Oberste Ebene" })).toBeVisible();
  await input.fill(`Unterbau ${suffix}`);
  await expect(page.getByText("Keine Treffer")).toBeVisible();
  await input.fill("stuetzmaure aussen");
  await expect(page.getByRole("option")).toHaveCount(1);
  const moved = page.waitForResponse("**/api/befehle/position_verschieben");
  await page.getByRole("option", { name: /Stützmauer/ }).click();
  const response = await moved;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toMatchObject({ position: source, uebergeordnet: target });
  const archived = await request.post("/api/befehle/position_archivieren", { data: { position: root } });
  expect(archived.ok()).toBe(true);
});

test("Baustruktur pflegen, früheren Stand ansehen, archivieren", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const suffix = info.project.name;
  const [shell, masonry, concrete, company] = ["Rohbau", "Mauerwerk", "Beton", "Müller Bau"].map(
    (n) => `${n} ${suffix}`,
  ) as [string, string, string, string];

  await page.goto("/positionen");
  await create(page, shell);
  await create(page, masonry, shell);
  await create(page, concrete, shell);

  await edit(page, masonry, async (dialog) => {
    await dialog.getByLabel("Dauer (Tage)").fill("10");
    await dialog.getByLabel("Fortschritt").fill("100");
    // Neuen Kontakt direkt in der Auswahl anlegen.
    const contact = dialog.getByRole("combobox", { name: "Ausführender Kontakt" });
    await contact.fill(company);
    const created = page.waitForResponse("**/api/befehle/kontakt_anlegen");
    await page.getByRole("option", { name: `„${company}“ neu anlegen` }).click();
    await created;
    await expect(contact).toHaveValue(company);
  });
  await edit(page, concrete, async (dialog) => {
    await dialog.getByLabel("Dauer (Tage)").fill("30");
  });
  await expect(row(page, masonry)).toContainText(company);
  // (10 Tage × 100 % + 30 Tage × 0 %) / 40 Tage
  await expect(row(page, shell)).toContainText("25 % · 40 Tage");

  const order = () =>
    page.getByRole("button", { name: new RegExp(`^Aktionen für (Mauerwerk|Beton) ${suffix}`) });
  await actions(page, concrete).click();
  await page.getByRole("menuitem", { name: "Nach oben" }).click();
  await expect(order().first()).toHaveAccessibleName(`Aktionen für ${concrete}`);

  if (suffix === "desktop") {
    // Drag & Drop: Mauerwerk wieder vor Beton ziehen.
    await row(page, masonry).dragTo(row(page, concrete), { targetPosition: { x: 100, y: 3 } });
    await expect(order().first()).toHaveAccessibleName(`Aktionen für ${masonry}`);
  }
  await page.screenshot({ path: info.outputPath("positionen.png") });

  await goTo(page, "Einstellungen");
  await page.getByRole("link", { name: "Zeitachse öffnen" }).click();
  const created = page.getByText(`Position „${shell}“ angelegt`).locator("../..");
  await created.getByRole("button", { name: "Stand ansehen" }).click();
  await expect(page.getByText("(nur ansehen)")).toBeVisible();
  await expect(row(page, shell)).toHaveCount(0);
  await expect(page.getByRole("button", { name: shell, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: masonry, exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Position anlegen" })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("frueherer-stand.png") });
  await page.getByRole("button", { name: "Zum aktuellen Stand" }).click();
  await expect(page.getByRole("button", { name: masonry, exact: true })).toBeVisible();

  await actions(page, shell).click();
  await page.getByRole("menuitem", { name: "Archivieren" }).click();
  await expect(page.getByRole("button", { name: masonry, exact: true })).toHaveCount(0);
  await page.getByRole("switch", { name: "Archivierte anzeigen" }).click();
  await actions(page, shell).click();
  await page.getByRole("menuitem", { name: "Wiederherstellen" }).click();
  await expect(page.getByRole("button", { name: masonry, exact: true })).toBeVisible();

  await goTo(page, "Kontakte");
  await page.getByRole("button", { name: company }).click();
  await expect(page.getByRole("dialog")).toContainText(`${shell} › ${masonry}`);
  expect(errors).toEqual([]);
});
