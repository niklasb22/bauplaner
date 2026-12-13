import fsp from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readBackup } from "../src/backup.ts";
import { addText, closeApp, openApp, saveBackup, tempDir, UI } from "./helpers.ts";

async function filledApp() {
  const app = await openApp();
  app.execute("einstellungen_aendern", { name: "Haus A" }, UI);
  const file = await addText(app, "Angebot Müller");
  return { app, file };
}

/** Backups werden beim Wiederherstellen gelöscht, deshalb wird eine Kopie übergeben. */
async function restoreCopy(app: Awaited<ReturnType<typeof openApp>>, zip: string) {
  const copy = `${zip}.copy.zip`;
  await fsp.copyFile(zip, copy);
  return app.restore(copy);
}

describe("Backup und Wiederherstellung", () => {
  it("Backup → Wiederherstellung → Backup ergibt denselben Inhalt", async () => {
    const { app, file } = await filledApp();
    const dir = await tempDir();
    const first = await saveBackup(app, path.join(dir, "1.zip"));

    const other = await openApp();
    await restoreCopy(other, first);
    const second = await saveBackup(other, path.join(dir, "2.zip"));

    const a = await readBackup(first);
    const b = await readBackup(second);
    expect(b.events).toEqual(a.events);
    expect(b.manifest.files).toEqual(a.manifest.files);
    expect(await fsp.readFile(other.getFile(file.hash).path, "utf8")).toBe("Angebot Müller");
  });

  it("sichert vor dem Einspielen den bisherigen Stand", async () => {
    const { app } = await filledApp();
    const dir = await tempDir();
    const old = await saveBackup(app, path.join(dir, "alt.zip"));
    app.execute("einstellungen_aendern", { name: "Haus B" }, UI);

    const result = await restoreCopy(app, old);
    expect(app.query("projekt_uebersicht", {})).toMatchObject({ name: "Haus A" });

    const safety = path.join(app.dataDir, "pre-restore", result.sicherung);
    await restoreCopy(app, safety);
    expect(app.query("projekt_uebersicht", {})).toMatchObject({ name: "Haus B" });
  });

  it("lehnt beschädigte Archive ab und lässt die Daten unberührt", async () => {
    const { app } = await filledApp();
    const dir = await tempDir();
    const good = await saveBackup(app, path.join(dir, "gut.zip"));
    const bytes = await fsp.readFile(good);

    const truncated = path.join(dir, "abgeschnitten.zip");
    await fsp.writeFile(truncated, bytes.subarray(0, bytes.length / 2));

    const tampered = path.join(dir, "verändert.zip");
    const copy = Buffer.from(bytes);
    const position = copy.indexOf("Angebot Müller");
    copy.write("X", position);
    await fsp.writeFile(tampered, copy);

    for (const broken of [truncated, tampered]) {
      await expect(restoreCopy(app, broken)).rejects.toThrow(/Backup ungültig/);
    }
    expect(app.query("projekt_uebersicht", {})).toMatchObject({ name: "Haus A", anzahlDateien: 1 });
  });

  it("nimmt eine zwischen den Umbenennungen abgebrochene Wiederherstellung zurück", async () => {
    const { app } = await filledApp();
    const { dataDir } = app;
    closeApp(app);
    await fsp.rename(path.join(dataDir, "store"), path.join(dataDir, "store.replaced"));
    const reopened = await openApp(dataDir);
    expect(reopened.query("projekt_uebersicht", {})).toMatchObject({ name: "Haus A" });
  });

  it("behält beim automatischen Backup nur die letzten N Stände", async () => {
    const { app } = await filledApp();
    for (let i = 0; i < 4; i++) {
      await app.autoBackup(2);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(await fsp.readdir(app.backupDir)).toHaveLength(2);
  });
});
