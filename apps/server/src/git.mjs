// Liest den letzten Tag und den Commit aus Git. Reines JavaScript, weil auch der Build ihn braucht.
import { execFileSync } from "node:child_process";

/**
 * @param {string} cwd
 * @returns {{ tag: string | null, commit: string | null }}
 */
export function gitStand(cwd) {
  const git = (/** @type {string[]} */ ...args) => {
    try {
      return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      // Kein Git installiert, kein Repository oder noch kein Tag.
      return null;
    }
  };
  return { tag: git("describe", "--tags", "--abbrev=0"), commit: git("rev-parse", "--short=10", "HEAD") };
}
