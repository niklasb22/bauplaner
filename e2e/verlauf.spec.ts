import { expect, test } from "@playwright/test";

test("Verlauf eines Kontakts mit E-Mail und Gesprächsnotiz", async ({ page, request }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const suffix = info.project.name;
  const run = async (name: string, data: object) => {
    const response = await request.post(`/api/befehle/${name}`, { data });
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const email = `verlauf-${suffix}@example.de`;
  await run("kontakt_anlegen", { name: `Verlauf ${suffix}`, email });
  await run("notiz_anlegen", {
    datum: "2027-03-02",
    titel: `Besprechung ${suffix}`,
    teilnehmer: [`Verlauf ${suffix}`],
    text: "Termine abgestimmt.",
  });
  const eml = [
    `Message-ID: <verlauf-${suffix}@example.de>`,
    `From: Firma <${email.toUpperCase()}>`,
    "To: bau@example.de",
    `Subject: Rueckfrage ${suffix}`,
    "Date: Mon, 01 Mar 2027 09:00:00 +0100",
    "Content-Type: text/plain; charset=utf-8",
    "",
    "Passt Dienstag?",
  ].join("\r\n");
  const upload = await request.post("/api/dateien", {
    multipart: { datei: { name: "frage.eml", mimeType: "message/rfc822", buffer: Buffer.from(eml) } },
  });
  await run("dokument_erfassen", { datei: (await upload.json()).hash });

  await page.goto("/kontakte");
  await page.getByRole("button", { name: `Verlauf ${suffix}` }).click();
  const drawer = page.getByRole("dialog").first();
  const entries = drawer.getByRole("link", { name: /E-Mail|Gesprächsnotiz/ });
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toContainText(`Besprechung ${suffix}`);
  await page.screenshot({ path: info.outputPath("verlauf.png"), animations: "disabled" });

  // Die E-Mail geht darüber auf, der Kontakt bleibt.
  await entries.nth(1).click();
  await expect(page).toHaveURL(/\/kontakte\?.*dokument=/);
  await expect(page.getByRole("dialog").last()).toContainText("Passt Dienstag?");
  await page.getByRole("dialog").last().locator(".mantine-Drawer-close").click();
  await expect(entries).toHaveCount(2);
  expect(errors).toEqual([]);
});
