import { expect, type Locator, type Page, test } from "@playwright/test";

/** Zieht eine Datei auf ein Element und lässt sie dort los. */
async function drop(page: Page, target: Locator, name: string, content: string) {
  const dataTransfer = await page.evaluateHandle(
    ([name, content]) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([content], name, { type: "text/plain" }));
      return transfer;
    },
    [name, content] as const,
  );
  await target.dispatchEvent("dragover", { dataTransfer });
  await target.dispatchEvent("drop", { dataTransfer });
}

test("Eine schon abgelegte Datei wird erkannt, auch unter anderem Namen", async ({ page }, info) => {
  // Eigene Inhalte je Browser und Wiederholung (--repeat-each), die Daten bleiben über Läufe hinweg.
  const suffix = `${info.project.name}${info.repeatEachIndex || ""}`;
  // Jeder Durchlauf braucht eigene Inhalte, sonst gäbe es dieselbe Datei schon aus einem anderen.
  const content = `Bodengutachten ${suffix}`;
  const warning = page.getByRole("dialog", { name: "Datei schon vorhanden" });

  await page.goto("/dokumente");
  const heading = page.getByRole("heading", { name: "Dokumente" });
  await drop(page, heading, `Gutachten ${suffix}.txt`, content);
  const drawer = page.getByRole("dialog").first();
  await expect(drawer.getByLabel("Titel")).toHaveValue(`Gutachten ${suffix}`);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  // Gleicher Inhalt, anderer Name: Hinweis, „Öffnen“ zeigt das vorhandene Dokument.
  await drop(page, heading, `scan-${suffix}.txt`, content);
  await expect(warning).toContainText(`„scan-${suffix}.txt“`);
  await expect(warning).toContainText(`Gutachten ${suffix}`);
  await page.screenshot({ path: info.outputPath("duplikat.png"), animations: "disabled" });
  await warning.getByRole("button", { name: `Öffnen: Gutachten ${suffix}` }).click();
  await expect(warning).toBeHidden();
  await expect(drawer.getByLabel("Titel")).toHaveValue(`Gutachten ${suffix}`);
  await page.keyboard.press("Escape");

  // „Nicht ablegen“ legt nichts an.
  await drop(page, heading, `nochmal-${suffix}.txt`, content);
  await warning.getByRole("button", { name: "Nicht ablegen" }).click();
  await expect(warning).toBeHidden();
  await page.getByLabel("Suchen").fill(suffix);
  await expect(page.getByText(`Gutachten ${suffix}`)).toHaveCount(1);

  // Im Text: ein Link auf das vorhandene Dokument statt einer Kopie.
  const day = `2027-08-0${["desktop", "handy", "iphone", "firefox"].indexOf(info.project.name) + 1}`;
  await page.goto(`/tagebuch/${day}`);
  const editor = page.getByRole("textbox", { name: "Eintrag" });
  await drop(page, editor, `foto-${suffix}.txt`, content);
  await warning.getByRole("button", { name: `Link einfügen: Gutachten ${suffix}` }).click();
  await expect(editor).toContainText(`[Gutachten ${suffix}]`);

  // „Trotzdem neu ablegen“ legt eine Kopie unter dem neuen Namen an.
  await drop(page, editor, `Kopie ${suffix}.txt`, content);
  await warning.getByRole("button", { name: "Trotzdem neu ablegen" }).click();
  await expect(editor).toContainText(`[Kopie ${suffix}]`);
});
