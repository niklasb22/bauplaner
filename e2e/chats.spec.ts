import { expect, test } from "@playwright/test";

test("WhatsApp-Export als Chat, im Tagebuch und beim Kontakt", async ({ page, request }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Eigene Namen je Browser und Wiederholung: Ein Chat mit demselben Partner würde sonst neue Fassung.
  const suffix = `${info.project.name}${info.repeatEachIndex || ""}`;
  const partner = `Eva ${suffix}`;
  const chat = (extra = "") =>
    [
      `# WhatsApp-Chat-Export: ${partner}`,
      "Exportdatum: 14. Dezember 2026 um 06:06",
      "",
      "---",
      "",
      "## 4. Dezember 2026",
      "",
      `[17:23] **${partner}:** Hast du schon einen Gerüstbauer? (${suffix})`,
      "mein Gerüst wäre frei.",
      "",
      "[17:30] **Du:** Noch nicht, gerne!",
      "",
      `[17:31] **${partner}:** [Dokument] Angebot Gerüst.pdf`,
      extra,
    ].join("\n");
  const response = await request.post("/api/befehle/kontakt_anlegen", {
    data: { name: `Gerüstbau ${suffix}`, ansprechpartner: partner },
  });
  expect(response.ok()).toBe(true);
  const contact = ((await response.json()) as { id: string }).id;

  await page.goto("/dokumente");
  let chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen" }).click();
  await (await chooser).setFiles({
    name: `WhatsApp ${suffix}.md`,
    mimeType: "text/markdown",
    buffer: Buffer.from(chat()),
  });
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByLabel("Titel")).toHaveValue(`WhatsApp: ${partner}`);
  const log = drawer.getByRole("log", { name: "Chatverlauf" });
  await expect(log).toContainText("Hast du schon einen Gerüstbauer?");
  await expect(log).toContainText("Noch nicht, gerne!");
  await expect(log).toContainText("Angebot Gerüst.pdf");
  await expect(drawer.getByRole("link", { name: `Gerüstbau ${suffix}` })).toBeVisible();
  await page.screenshot({ path: info.outputPath("chat.png"), animations: "disabled" });

  // Ein neuerer Export ersetzt den Chat als neue Fassung.
  chooser = page.waitForEvent("filechooser");
  await drawer.getByRole("button", { name: "Neue Fassung hochladen…" }).click();
  await (await chooser).setFiles({
    name: `WhatsApp ${suffix} neu.md`,
    mimeType: "text/markdown",
    buffer: Buffer.from(chat("\n---\n\n## 6. Dezember 2026\n\n[08:00] **Du:** Gerüst steht, danke!")),
  });
  await drawer.getByRole("button", { name: "Fassung ablegen" }).click();
  await expect(log).toContainText("Gerüst steht, danke!");
  await expect(drawer.getByText(/Fassung 2 · 06\.12\.2026 \(aktuell\)/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Im Tagebuch am Tag der Nachrichten.
  await page.goto("/tagebuch/2026-12-04");
  const day = page.getByRole("log", { name: "Chatverlauf" }).filter({ hasText: `Gerüstbauer? (${suffix})` });
  await expect(day).toBeVisible();
  await expect(day).not.toContainText("Gerüst steht");
  await page.screenshot({ path: info.outputPath("tagebuch.png"), animations: "disabled" });

  // Beim Kontakt ein Eintrag je Tag; er öffnet den Chat.
  await page.goto(`/kontakte?kontakt=${contact}`);
  const entry = page.getByRole("link", { name: /04\.12\.2026 · WhatsApp/ });
  await expect(entry).toContainText(`${partner}: Hast du schon einen Gerüstbauer?`);
  await expect(page.getByRole("link", { name: /06\.12\.2026 · WhatsApp/ })).toBeVisible();
  await entry.click();
  await expect(page.getByRole("dialog").getByRole("log", { name: "Chatverlauf" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Chat ohne passenden Namen von Hand einem Kontakt zuordnen", async ({ page, request }, info) => {
  const suffix = `${info.project.name}${info.repeatEachIndex || ""}`;
  const partner = `Unbekannt ${suffix}`;
  const firm = `Dachdecker ${suffix}`;
  const response = await request.post("/api/befehle/kontakt_anlegen", { data: { name: firm } });
  const contact = ((await response.json()) as { id: string }).id;
  const chat = [
    `# WhatsApp-Chat-Export: ${partner}`,
    "",
    "## 8. Dezember 2026",
    "",
    `[07:10] **${partner}:** Ziegel kommen morgen, ${suffix}.`,
  ].join("\n");

  // Ohne Kontakt steht der Chat bei den Warnungen.
  await page.goto("/dokumente");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Hochladen" }).click();
  await (await chooser).setFiles({ name: "chat.md", mimeType: "text/markdown", buffer: Buffer.from(chat) });
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText("Kein Kontakt zugeordnet");
  await page.keyboard.press("Escape");
  await page.goto("/einstellungen");
  const warning = page.getByRole("alert").filter({ hasText: `WhatsApp: ${partner}` });
  await expect(warning).toContainText("WhatsApp-Chat ohne Kontakt");
  await warning.getByRole("link", { name: `WhatsApp: ${partner}` }).click();

  await drawer.getByRole("combobox", { name: "Kontakte" }).fill(firm);
  await page.getByRole("option", { name: firm }).click();
  await page.keyboard.press("Escape");
  await drawer.getByRole("button", { name: "Speichern" }).click();
  await expect(drawer.getByRole("link", { name: firm })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alert").filter({ hasText: `WhatsApp: ${partner}` })).toHaveCount(0);

  await page.goto(`/kontakte?kontakt=${contact}`);
  await expect(page.getByRole("link", { name: /08\.12\.2026 · WhatsApp/ })).toContainText(
    `Ziegel kommen morgen, ${suffix}.`,
  );
});
