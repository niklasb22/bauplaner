import { expect, test } from "@playwright/test";

test(
  "Kreditangebote vergleichen, abschließen und Teilabrufe buchen",
  { tag: "@mobil" },
  async ({ page }, info) => {
    await page.goto("/kredite");
    const modal = page.getByRole("dialog");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const save = async (name: string) => {
      await modal.getByRole("button", { name, exact: true }).click();
      await expect(modal).toBeHidden();
    };
    const add = async (bank: string) => {
      await button("Angebot anlegen").click();
      await modal.getByRole("textbox", { name: "Bank", exact: true }).fill(bank);
      await modal.getByLabel("Darlehenssumme").fill("120000");
      await modal.getByLabel("Sollzins p. a.").fill("3");
      await modal.getByLabel("Zusage / geplanter Beginn").fill("01.01.2024");
      await modal.getByLabel("Zusage / geplanter Beginn").press("Tab");
      await expect(modal).toContainText("500,00 €");
      await save("Konditionen speichern");
      await expect(page.getByRole("heading", { name: bank, exact: true })).toBeVisible();
    };
    const bank = `Anbieter A ${info.project.name}`;
    await add(bank);
    await add("Anbieter B");
    await button("Nach 6 Monaten").click();
    await button(bank).click();
    await button("Als Vertrag übernehmen").click();
    await save("Vertrag bestätigen");
    await expect(button("Auszahlung")).toBeVisible();
    const book = async (kind: string, date: string, amount: string) => {
      await button(kind).click();
      const valueDate = modal.getByLabel("Wertstellung");
      await valueDate.fill(date);
      await valueDate.press("Tab");
      await modal.getByRole("textbox", { name: "Betrag", exact: true }).fill(amount);
      await save("Buchung speichern");
    };
    await book("Auszahlung", "01.01.2024", "60000");
    await expect(page.getByText("60.000,00 € abrufbar")).toBeVisible();
    await book("Rate", "31.01.2024", "500");
    await expect(page.getByText(/Sollzinsen 150,00.*Tilgung 350,00/)).toBeVisible();
    await book("Sondertilgung", "15.02.2024", "1000");
    await expect(page.getByText("58.650,00 €", { exact: true }).filter({ visible: true })).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "Tilgungsplan" }).click();
    await expect(page.getByText(/fehlt noch eine geplante Auszahlung/)).toBeVisible();
    await page.getByRole("tab", { name: "Buchungen" }).click();
    await button("Stornieren").first().click();
    await save("Storno bestätigen");
    await expect(page.getByText("59.650,00 €", { exact: true }).filter({ visible: true })).toBeVisible();
    await button("Angebot · Anbieter B").click();
    await expect(button("Als Vertrag übernehmen")).toHaveCount(0);
  },
);
