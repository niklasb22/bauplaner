import { expect, type Page, test } from "@playwright/test";

/** Ein kleines JPEG mit Aufnahmedatum in den EXIF-Daten (Feld DateTime). */
async function photo(page: Page, day: string): Promise<Buffer> {
  const jpeg = await page.screenshot({ type: "jpeg", clip: { x: 0, y: 0, width: 40, height: 40 } });
  const text = Buffer.from(`${day.replaceAll("-", ":")} 09:30:00\0`, "latin1");
  const tiff = Buffer.alloc(26);
  tiff.write("II", 0, "latin1");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8);
  // Ein Eintrag: DateTime, ASCII, Länge, Stelle des Texts direkt hinter dem Verzeichnis.
  tiff.writeUInt16LE(0x0132, 10);
  tiff.writeUInt16LE(2, 12);
  tiff.writeUInt32LE(text.length, 14);
  tiff.writeUInt32LE(26, 18);
  tiff.writeUInt32LE(0, 22);
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff, text]);
  const header = Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255]);
  return Buffer.concat([jpeg.subarray(0, 2), header, body, jpeg.subarray(2)]);
}

const german = (iso: string) => iso.split("-").reverse().join(".");

test("Fotos landen auf Wunsch am Tag ihrer Aufnahme", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Eigene Tage je Gerät, alle teilen sich den Datenbestand.
  const offset =
    ["desktop", "handy", "iphone", "firefox"].indexOf(info.project.name) * 4 + info.repeatEachIndex * 20;
  const shift = (days: number) => new Date(Date.UTC(2025, 6, 10 + offset + days)).toISOString().slice(0, 10);
  const day = shift(0);
  const before = shift(-2);
  const later = shift(1);

  await page.goto(`/tagebuch/${day}`);
  const editor = page.getByRole("textbox", { name: "Eintrag" });
  await editor.click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Bilder wählen" }).click();
  await (await chooser).setFiles([
    { name: "heute.jpg", mimeType: "image/jpeg", buffer: await photo(page, day) },
    { name: "vorgestern.jpg", mimeType: "image/jpeg", buffer: await photo(page, before) },
  ]);
  const dialog = page.getByRole("dialog");
  const spread = dialog.getByRole("checkbox", { name: "Auf ihre Aufnahmetage verteilen" });
  await expect(spread).toBeChecked();
  await expect(dialog).toContainText(`1 von 2 Bildern wurde am ${german(before)} aufgenommen.`);
  await dialog.screenshot({ path: info.outputPath("dialog.png") });
  await dialog.getByRole("button", { name: "Verkleinert" }).click();

  // Das Bild von heute steht im Editor, das andere gleich im Eintrag seines Tages.
  await expect(editor).toContainText("![heute.jpg]");
  await expect(editor).not.toContainText("vorgestern.jpg");
  const placed = page.getByRole("alert").filter({ hasText: "Am Aufnahmetag ins Tagebuch gelegt" });
  await expect(placed).toContainText(`1 Bild am ${german(before)}`);
  await expect(placed.getByRole("link", { name: german(before) })).toHaveAttribute(
    "href",
    `/tagebuch/${before}`,
  );

  // Ohne Haken bleibt es hier.
  const again = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Bilder wählen" }).click();
  await (await again).setFiles({
    name: "morgen.jpg",
    mimeType: "image/jpeg",
    buffer: await photo(page, later),
  });
  await spread.uncheck();
  await dialog.getByRole("button", { name: "Verkleinert" }).click();
  await expect(editor).toContainText("![morgen.jpg]");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("img", { name: "morgen.jpg" })).toBeVisible();

  await page.goto(`/tagebuch/${before}`);
  await expect(page.getByRole("img", { name: "vorgestern.jpg" })).toBeVisible();
  expect(errors).toEqual([]);
});
