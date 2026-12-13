import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Schreibt sw.js mit der Liste aller Dateien dieses Builds. */
function serviceWorker(): Plugin {
  const dir = import.meta.dirname;
  return {
    name: "service-worker",
    apply: "build",
    generateBundle(_options, bundle) {
      const files = [
        ...Object.keys(bundle).filter((file) => file !== "index.html" && !file.endsWith(".map")),
        ...fs.readdirSync(path.join(dir, "public")),
      ];
      const shell = ["/", ...files.map((file) => `/${file}`)];
      // Ändert sich irgendetwas, bekommt der Zwischenspeicher einen neuen Namen.
      const version = createHash("sha256")
        .update(shell.join())
        .update(String((bundle["index.html"] as { source?: string })?.source ?? ""))
        .digest("hex")
        .slice(0, 12);
      const source = fs
        .readFileSync(path.join(dir, "sw.js"), "utf8")
        .replace("__VERSION__", version)
        .replace("__SHELL__", JSON.stringify(shell));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  // Gespeicherte Daten eines älteren Builds werden verworfen.
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  // Selbst gehostet im LAN: ein Bündel ist einfacher als Aufteilen.
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    port: 5173,
    // changeOrigin aus: Der Server vergleicht Host und Origin (Schutz vor fremden Webseiten).
    proxy: { "/api": { target: "http://127.0.0.1:3000", changeOrigin: false } },
  },
});
