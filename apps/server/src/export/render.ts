// Setzt die HTML-Fassung mit Paged.js in Seiten und lässt Chromium daraus das PDF erzeugen.
import fsp from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { DomainError } from "@bauplaner/core";
import { type Browser, chromium } from "playwright-core";

const ORIGIN = "http://export.bauplaner";
const TIMEOUT = 15 * 60 * 1000;

export interface ImageSource {
  path: string;
  mimeType: string;
}

async function launch(executablePath: string | undefined): Promise<Browser> {
  try {
    return await chromium.launch(
      executablePath
        ? { executablePath }
        : // Unter Windows ist Edge vorhanden, sonst der von Playwright installierte Chromium.
          { channel: process.platform === "win32" ? "msedge" : undefined },
    );
  } catch (error) {
    console.error("Chromium lässt sich nicht starten:", error);
    throw new DomainError(
      "ungueltig",
      "Für den PDF-Export wird Chromium benötigt. Pfad über BAUPLANER_CHROMIUM angeben.",
    );
  }
}

/** Der Browser erreicht nur, was hier ausgeliefert wird. Alles andere wird blockiert. */
export async function renderPdf(
  body: string,
  style: string,
  title: string,
  image: (hash: string) => Promise<ImageSource | null>,
  onPage: (pages: number) => void,
  executablePath?: string,
): Promise<Buffer> {
  const require = createRequire(import.meta.url);
  // Das Paket gibt nur seinen Einstieg frei, das Browser-Skript liegt daneben.
  const paged = path.join(path.dirname(require.resolve("pagedjs")), "../dist/paged.polyfill.js");
  const escaped = title.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escaped}</title>
<style>${style}</style><script src="/setup.js"></script><script src="/paged.js"></script></head>
<body>${body}</body></html>`;

  const browser = await launch(executablePath);
  try {
    const page = await browser.newPage();
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
      if (url.pathname === "/setup.js") {
        const setup = "window.PagedConfig = { after: () => { window.pagedDone = true; } };";
        return route.fulfill({ contentType: "text/javascript", body: setup });
      }
      if (url.pathname === "/paged.js") {
        return route.fulfill({ contentType: "text/javascript", body: await fsp.readFile(paged) });
      }
      const hash = /^\/img\/([0-9a-f]{64})$/.exec(url.pathname)?.[1];
      const source = hash ? await image(hash) : null;
      if (!source) return route.abort();
      return route.fulfill({ contentType: source.mimeType, body: await fsp.readFile(source.path) });
    });
    await page.goto(`${ORIGIN}/`, { timeout: TIMEOUT });
    const timer = setInterval(() => {
      page
        .locator(".pagedjs_page")
        .count()
        .then(onPage, () => {});
    }, 1000);
    try {
      await page.waitForFunction("window.pagedDone === true", undefined, { timeout: TIMEOUT });
    } finally {
      clearInterval(timer);
    }
    return await page.pdf({ preferCSSPageSize: true, printBackground: true, outline: true, tagged: true });
  } finally {
    await browser.close();
  }
}
