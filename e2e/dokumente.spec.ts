import { expect, type Request, test } from "@playwright/test";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

test("Dokumente hochladen, zuordnen und aus dem Tagebuch darauf verweisen", async ({
  page,
  request,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const suffix = info.project.name;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json() as Promise<{ id: string }>;
  };
  const position = await run("position_anlegen", { name: `Küche ${suffix}` });
  const contact = await run("kontakt_anlegen", { name: `Küchenbau ${suffix}` });
  await run("rechnung_erfassen", {
    kontakt: contact.id,
    betrag: 900,
    status: "erwartet",
    nummer: `K-${suffix}`,
    aufteilung: [{ position: position.id }],
  });

  await page.goto("/dokumente");
  let chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen" }).click();
  await (await chooser).setFiles({ name: `Vertrag ${suffix}.pdf`, mimeType: "application/pdf", buffer: PDF });
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByLabel("Titel")).toHaveValue(`Vertrag ${suffix}`);
  await drawer.getByRole("combobox", { name: "Positionen" }).fill("kuehce");
  await page.getByRole("option", { name: `Küche ${suffix}` }).click();
  await page.keyboard.press("Escape");
  await drawer.getByRole("button", { name: "Speichern" }).click();
  await expect(drawer.getByRole("button", { name: "Speichern" })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("dokument.png") });

  // Im Tagebuch eine Datei anhängen und mit @ auf die Rechnung verweisen.
  const day = `2027-06-0${["desktop", "iphone"].indexOf(suffix) + 1}`;
  await page.goto(`/tagebuch/${day}`);
  const editor = page.getByRole("textbox", { name: "Eintrag" });
  chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Datei anhängen" }).click();
  await (await chooser).setFiles({
    name: `Aufmaß ${suffix}.txt`,
    mimeType: "text/plain",
    buffer: Buffer.from("3,20 m"),
  });
  await expect(editor).toContainText(`[Aufmaß ${suffix}]`);
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(`Siehe @K-${suffix}`);
  await page.getByRole("option", { name: new RegExp(`K-${suffix}`) }).click();
  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(page.getByRole("link", { name: new RegExp(`Rechnung Küchenbau ${suffix}`) })).toBeVisible();
  await page.screenshot({ path: info.outputPath("tag.png"), fullPage: true });
  await page.getByRole("link", { name: `Aufmaß ${suffix}` }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Herunterladen" })).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("Erwähnt im Tagebuch");

  // Bei der Position stehen die zugeordneten Dokumente.
  await page.goto(`/positionen?position=${position.id}`);
  await page
    .getByRole("dialog")
    .getByRole("link", { name: new RegExp(`Vertrag ${suffix}`) })
    .click();
  await expect(page.getByRole("dialog").getByLabel("Titel")).toHaveValue(`Vertrag ${suffix}`);
  expect(errors).toEqual([]);
});

test("E-Mail ablegen, lesen und im Tagebuch wiederfinden", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Chromium meldet die Anfrage und sperrt sie dann wegen der Content-Security-Policy. Zählt nur, was durchkam.
  const outside = new Set<Request>();
  page.on("request", (r) => r.url().includes("example.invalid") && outside.add(r));
  page.on("requestfailed", (r) => r.failure()?.errorText === "csp" && outside.delete(r));
  const suffix = info.project.name;
  const day = ["desktop", "iphone"].indexOf(suffix) + 1;
  const eml = [
    `Message-ID: <kueche-${suffix}@example.de>`,
    "From: Planung <planung@example.de>",
    "To: Bauherr <bau@example.de>",
    `Subject: Aufmass ${suffix}`,
    `Date: Tue, 0${day} Jun 2027 09:00:00 +0200`,
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="x"',
    "",
    "--x",
    "Content-Type: text/html; charset=utf-8",
    "",
    '<p>Guten Morgen,</p><p>das <b>Aufmass</b> folgt.</p><img src="https://example.invalid/pixel.gif">',
    "<script>parent.document.title = 'gekapert'</script>",
    "--x",
    "Content-Type: text/plain; name=masse.txt",
    "Content-Disposition: attachment; filename=masse.txt",
    "",
    "3,20 m",
    "--x--",
    "",
  ].join("\r\n");

  await page.goto("/dokumente");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen" }).click();
  await (await chooser).setFiles({ name: "mail.eml", mimeType: "message/rfc822", buffer: Buffer.from(eml) });
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByLabel("Titel")).toHaveValue(`Aufmass ${suffix}`);
  await expect(drawer).toContainText("planung@example.de");
  // Die formatierte Fassung ist die erste Ansicht.
  const formatted = page.frameLocator('iframe[title="E-Mail"]').locator("b");
  await expect(formatted).toHaveText("Aufmass");
  await expect(drawer.getByRole("link", { name: /masse\.txt/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath("mail.png"), animations: "disabled" });
  await drawer.getByText("Text", { exact: true }).click();
  await expect(drawer).toContainText("das Aufmass folgt.");

  await page.goto(`/tagebuch/2027-06-0${day}`);
  await page.getByRole("link", { name: new RegExp(`Aufmass ${suffix}`) }).click();
  await expect(formatted).toHaveText("Aufmass");
  // Nur die Seitenleiste geht auf, das Tagebuch bleibt.
  await expect(page).toHaveURL(new RegExp(`/tagebuch/2027-06-0${day}\\?dokument=`));

  expect(await page.title()).not.toBe("gekapert");
  expect([...outside].map((r) => r.url())).toEqual([]);
  expect(errors).toEqual([]);
});

test(
  "Plan ablegen, neue Fassung mit Datum, sichtbar im Tagebuch",
  { tag: "@mobil" },
  async ({ page, request }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const suffix = info.project.name;
    const day = ["desktop", "iphone"].indexOf(suffix) + 1;
    await request.post("/api/befehle/position_anlegen", { data: { name: `Einbauküche ${suffix}` } });
    const file = (text: string) => ({
      name: `Küchenplan ${suffix}.pdf`,
      mimeType: "application/pdf",
      buffer: Buffer.from(`%PDF-1.4 ${text} ${suffix}`),
    });

    await page.goto("/dokumente");
    await page.getByRole("radiogroup").getByText("Pläne", { exact: true }).click();
    let chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Hochladen" }).click();
    await (await chooser).setFiles(file("eins"));
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByRole("switch", { name: "Plan mit Fassungen" })).toBeChecked();
    await drawer.getByRole("combobox", { name: "Positionen" }).click();
    await page.getByRole("option", { name: `Einbauküche ${suffix}` }).click();
    await page.keyboard.press("Escape");
    await drawer.getByRole("button", { name: "Speichern" }).click();
    await expect(drawer.getByRole("button", { name: "Speichern" })).toBeDisabled();

    chooser = page.waitForEvent("filechooser");
    await drawer.getByRole("button", { name: "Neue Fassung hochladen…" }).click();
    await (await chooser).setFiles(file("zwei"));
    await drawer.getByLabel("Was hat sich geändert?").fill("Spüle ans Fenster");
    await drawer.getByLabel("Datum der Änderung").fill(`0${day}.07.2027`);
    await drawer.getByLabel("Datum der Änderung").press("Tab");
    await drawer.getByRole("button", { name: "Fassung ablegen" }).click();
    await expect(drawer).toContainText("Fassung 2 · 0");
    await page.screenshot({ path: info.outputPath("plan.png"), animations: "disabled" });

    await page.goto(`/tagebuch/2027-07-0${day}`);
    await page.getByRole("link", { name: new RegExp(`Küchenplan ${suffix} · Fassung 2`) }).click();
    await expect(page.getByRole("dialog")).toContainText("Spüle ans Fenster");
    // Der Reiter „Pläne“ öffnet mit einem Klick die aktuelle Fassung.
    await page.goto("/plaene");
    await page.getByRole("button", { name: new RegExp(`^Küchenplan ${suffix}`) }).click();
    // Die Testdatei ist kein echtes PDF: Es bleibt bei einer Meldung, die Ansicht steht weiter.
    await expect(page.getByRole("dialog")).toContainText("Das PDF lässt sich nicht anzeigen");
    await page.getByRole("dialog").locator(".mantine-Modal-close").click();
    await page.getByRole("button", { name: `Angaben und Fassungen: Küchenplan ${suffix}` }).click();
    await expect(page.getByRole("dialog")).toContainText("Fassung 2");
    expect(errors).toEqual([]);
  },
);
