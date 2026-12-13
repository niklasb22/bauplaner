// Die zuletzt geladenen Daten bleiben im Browser gespeichert und sind ohne Verbindung lesbar.
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";

declare const __BUILD__: string;
export const BUILD = __BUILD__;

const STORE = "stand";

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("bauplaner", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

// Ohne Speicher (privates Fenster, voller Speicher) läuft die App einfach ohne Zwischenstand.
const ignore = () => undefined;

let pending: PersistedClient | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

export const persister: Persister = {
  persistClient(client) {
    // Gesammelt schreiben: Beim Laden einer Seite ändern sich viele Abfragen kurz nacheinander.
    pending = client;
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      void run("readwrite", (store) => store.put(pending, "abfragen")).catch(ignore);
    }, 500);
  },
  restoreClient: () =>
    run<PersistedClient | undefined>("readonly", (store) => store.get("abfragen")).catch(ignore),
  removeClient: () => run("readwrite", (store) => store.delete("abfragen")).then(ignore, ignore),
};
