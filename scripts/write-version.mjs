// Hält beim Bauen fest, aus welchem Stand die Anwendung stammt: apps/server/dist/version.json.
import fs from "node:fs";
import path from "node:path";
import { gitStand } from "../apps/server/src/git.mjs";

const root = path.join(import.meta.dirname, "..");
const out = path.join(root, "apps/server/dist");
const stand = gitStand(root);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "version.json"), `${JSON.stringify(stand)}\n`);
console.log(`Stand: ${stand.tag ?? "kein Tag"}, ${stand.commit ?? "Commit unbekannt"}`);
