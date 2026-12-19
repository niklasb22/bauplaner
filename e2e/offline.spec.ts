import { expect, test } from "@playwright/test";

test(
  "Installierbar, und ohne Verbindung bleibt das Gesehene lesbar",
  { tag: "@mobil" },
  async ({ page, context, request }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const suffix = info.project.name;
    const name = `Funkloch ${suffix}`;
    await request.post("/api/befehle/position_anlegen", { data: { name } });

    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest.display).toBe("standalone");
    for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);

    await page.goto("/positionen");
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    // Erst wenn der Service Worker zuständig ist, startet die App ohne Server.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((done) => navigator.serviceWorker.addEventListener("controllerchange", done));
      }
    });
    // Die Daten werden gesammelt gespeichert.
    await page.waitForTimeout(1500);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(page.getByText("Keine Verbindung zum Server.", { exact: false }).first()).toBeVisible();
    await page.screenshot({ path: info.outputPath("offline.png") });

    // Auch eine noch nicht besuchte Ansicht startet, nur ohne Daten.
    await page.goto("/tagebuch/2027-09-01");
    await expect(page.getByText("1. September 2027")).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText("Keine Verbindung zum Server.", { exact: false })).toHaveCount(0, {
      timeout: 20_000,
    });
    expect(errors).toEqual([]);
  },
);
