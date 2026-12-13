// Das Demo-Verzeichnis ist getrennt vom echten Datenbestand. Nur ein selbst angelegtes wird angefasst.
import fsp from "node:fs/promises";
import path from "node:path";

const MARKER = "bauplaner-demo.txt";
const READY = "bereit";

/** true, wenn `child` gleich `parent` ist oder darin liegt. */
function contains(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * Bereitet das Demo-Verzeichnis vor und meldet, ob es noch befüllt werden muss. Gelöscht wird nur ein
 * Verzeichnis mit der Kennzeichnung der Demo, niemals eines mit fremdem Inhalt.
 */
export async function prepareDemoDir(dir: string, realDataDirs: string[], reset: boolean): Promise<boolean> {
  for (const real of realDataDirs) {
    if (contains(real, dir) || contains(dir, real)) {
      throw new Error(`Die Demo darf nicht im echten Datenverzeichnis liegen (${real}).`);
    }
  }
  const marker = path.join(dir, MARKER);
  const state = await fsp.readFile(marker, "utf8").catch(() => null);
  if (state === null) {
    const content = await fsp.readdir(dir).catch(() => []);
    if (content.length > 0) {
      throw new Error(`${dir} ist nicht leer und kein Demo-Verzeichnis. Es wird nicht angefasst.`);
    }
  } else if (!reset && state.startsWith(READY)) {
    return false;
  } else {
    // Neu aufsetzen: auf Wunsch oder weil das letzte Befüllen abgebrochen ist.
    await fsp.rm(dir, { recursive: true, force: true });
  }
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(marker, "wird befüllt\n");
  return true;
}

export const markDemoReady = (dir: string) => fsp.writeFile(path.join(dir, MARKER), `${READY}\n`);
