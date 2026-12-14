import { expect, test } from "@playwright/test";

test("Angebote erscheinen bei den Dokumenten, mit Fassungen in wählbarer Reihenfolge", async ({
  page,
  request,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Eigene Namen und Inhalte je Browser und Wiederholung, die Daten bleiben über Läufe hinweg.
  const suffix = `${info.project.name}${info.repeatEachIndex || ""}`;
  const pdf = (text: string, name: string) => ({
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from(`%PDF-1.4 ${text} ${suffix}`),
  });
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id: string }>;
  };
  const upload = await request.post("/api/dateien", { multipart: { datei: pdf("erstes", "dach.pdf") } });
  const { hash } = (await upload.json()) as { hash: string };
  const position = await run("position_anlegen", { name: `Carport ${suffix}` });
  await run("kontakt_anlegen", { name: `Holzbau ${suffix}` });
  await run("angebot_erfassen", {
    position: `Carport ${suffix}`,
    kontakt: `Holzbau ${suffix}`,
    datum: "2027-03-01",
    betrag: 20000,
    datei: hash,
  });

  // Das Angebot steht in der Dokumentliste und im eigenen Reiter.
  await page.goto("/dokumente");
  await page.getByRole("radiogroup").getByText("Angebote", { exact: true }).click();
  await page.getByLabel("Suchen").fill(`Holzbau ${suffix}`);
  await page.getByText(`Angebot Holzbau ${suffix}`).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("Fassung 1 · 01.03.2027")).toBeVisible();

  // Eine überarbeitete Fassung wird die aktuelle.
  const add = async (file: ReturnType<typeof pdf>, amount: string, date: string, note = "") => {
    const chooser = page.waitForEvent("filechooser");
    await drawer.getByRole("button", { name: "Neue Fassung hochladen…" }).click();
    await (await chooser).setFiles(file);
    await drawer.getByLabel("Betrag (brutto)").last().fill(amount);
    if (note) await drawer.getByLabel("Was hat sich geändert?").fill(note);
    await drawer.getByLabel("Datum dieser Fassung").fill(date);
    await drawer.getByLabel("Datum dieser Fassung").press("Tab");
    await drawer.getByRole("button", { name: "Fassung ablegen" }).click();
    await expect(drawer.getByRole("button", { name: "Fassung ablegen" })).toBeHidden();
  };
  await add(pdf("zweites", "dach-2.pdf"), "18500", "15.03.2027", "Rabatt");
  await expect(drawer.getByText(/Fassung 2 · 15\.03\.2027 · 18\.500,00\s€ \(aktuell\)/)).toBeVisible();

  // Ein nachgereichter alter Stand landet nach seinem Datum ganz unten; die aktuelle bleibt.
  await add(pdf("altes", "dach-alt.pdf"), "25000", "10.02.2027");
  await expect(drawer.getByText(/Fassung 1 · 10\.02\.2027 · 25\.000,00\s€/)).toBeVisible();
  await expect(drawer.getByText(/Fassung 3 · 15\.03\.2027 · 18\.500,00\s€ \(aktuell\)/)).toBeVisible();

  // Mit den Pfeilen wird die Fassung vom 01.03. wieder die aktuelle.
  await drawer.getByRole("button", { name: "Fassung 2 nach oben" }).click();
  await expect(drawer.getByText(/Fassung 3 · 01\.03\.2027 · 20\.000,00\s€ \(aktuell\)/)).toBeVisible();
  await expect(drawer.getByLabel("Betrag (brutto)")).toHaveValue(/20\.000/);
  await page.screenshot({ path: info.outputPath("angebot.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(
    page.getByText(new RegExp(`Fassung 3 · 01\\.03\\.2027 · 20\\.000,00\\s€ · Carport ${suffix}`)),
  ).toBeVisible();

  // Die Position verweist auf das Angebot.
  await page.goto(`/positionen?position=${position.id}`);
  await page.getByRole("link", { name: new RegExp(`Holzbau ${suffix}.*Fassung 3`) }).click();
  await expect(page.getByRole("dialog", { name: "Angebot" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Pläne: alten Stand nachreichen und Reihenfolge ändern", async ({ page }, info) => {
  const suffix = `${info.project.name}${info.repeatEachIndex || ""}`;
  const file = (text: string) => ({
    name: `Grundriss ${suffix}.pdf`,
    mimeType: "application/pdf",
    buffer: Buffer.from(`%PDF-1.4 ${text} ${suffix}`),
  });
  await page.goto("/dokumente");
  await page.getByRole("radiogroup").getByText("Pläne", { exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen" }).click();
  await (await chooser).setFiles(file("aktuell"));
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("switch", { name: "Plan mit Fassungen" })).toBeChecked();

  const next = page.waitForEvent("filechooser");
  await drawer.getByRole("button", { name: "Neue Fassung hochladen…" }).click();
  await (await next).setFiles(file("entwurf"));
  await drawer.getByLabel("Was hat sich geändert?").fill("Erster Entwurf");
  await drawer.getByLabel("Datum der Änderung").fill("01.01.2020");
  await drawer.getByLabel("Datum der Änderung").press("Tab");
  await drawer.getByRole("button", { name: "Fassung ablegen" }).click();
  // Der Entwurf ist älter und wird Fassung 1, der zuerst hochgeladene Plan bleibt aktuell.
  await expect(drawer.getByText("Fassung 1 · 01.01.2020")).toBeVisible();
  await expect(drawer.getByText(/Fassung 2 · .* \(aktuell\)/)).toBeVisible();

  await drawer.getByRole("button", { name: "Fassung 1 nach oben" }).click();
  await expect(drawer.getByText("Fassung 2 · 01.01.2020 (aktuell)")).toBeVisible();
  await expect(drawer.getByText("Erster Entwurf")).toBeVisible();
});
