import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Selbst gehostet im LAN: ein Bündel ist einfacher als Aufteilen.
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    port: 5173,
    // changeOrigin aus: Der Server vergleicht Host und Origin (Schutz vor fremden Webseiten).
    proxy: { "/api": { target: "http://127.0.0.1:3000", changeOrigin: false } },
  },
});
