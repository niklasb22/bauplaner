// Service Worker: Die Oberfläche startet auch ohne Verbindung, gesehene Dateien bleiben abrufbar.
// Die Daten selbst speichert die App (src/offline.ts). VERSION und SHELL setzt der Build ein.
const VERSION = "__VERSION__";
const SHELL = __SHELL__;
const SHELL_CACHE = `shell-${VERSION}`;
const FILES = "dateien";
const MAX_FILES = 300;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((n) => n !== SHELL_CACHE && n !== FILES).map((n) => caches.delete(n))),
      )
      .then(() => self.clients.claim()),
  );
});

async function keep(name, request, response) {
  // Teilantworten lassen sich nicht speichern.
  if (response.status !== 200) return;
  const cache = await caches.open(name);
  await cache.put(request, response);
  if (name !== FILES) return;
  const keys = await cache.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_FILES))) await cache.delete(old);
}

/** Erst der Server, ohne ihn der gespeicherte Stand. */
async function networkFirst(event, name, fallback) {
  try {
    const response = await fetch(event.request);
    if (name) event.waitUntil(keep(name, event.request, response.clone()));
    return response;
  } catch (error) {
    const cached = await caches.match(fallback ?? event.request);
    if (cached) return cached;
    throw error;
  }
}

/** Für Inhalte, die sich unter derselben Adresse nie ändern. */
async function cacheFirst(event, name) {
  const cached = await caches.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  event.waitUntil(keep(name, event.request, response.clone()));
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.headers.has("range")) return;
  const path = url.pathname;

  if (path.startsWith("/api/dateien/")) event.respondWith(cacheFirst(event, FILES));
  else if (path.startsWith("/api/mails/") || path === "/api/version") {
    event.respondWith(networkFirst(event, FILES));
  }
  // Alles andere am Server braucht den Server: Ereignisse, Export, Backup, MCP.
  else if (/^\/(api|mcp|health)(\/|$)/.test(path)) return;
  else if (request.mode === "navigate") event.respondWith(networkFirst(event, null, "/"));
  else event.respondWith(cacheFirst(event, SHELL_CACHE));
});
