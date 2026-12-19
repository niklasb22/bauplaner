// Prüft Commit-Nachrichten auf Conventional Commits, aus denen release-please Version und Changelog macht.
//
//   node scripts/check-commits.mjs <von>..<bis>     alle Commits dazwischen (CI)
//   node scripts/check-commits.mjs --datei <Datei>  eine Nachricht (commit-msg-Hook, siehe .githooks)
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const TYPES = [
  "feat",
  "fix",
  "perf",
  "deps",
  "refactor",
  "docs",
  "test",
  "build",
  "ci",
  "chore",
  "style",
  "revert",
];
const PATTERN = new RegExp(`^(${TYPES.join("|")})(\\([^()\\s][^()]*\\))?!?: \\S`);
// Was Git selbst schreibt, darf bleiben.
const GIT = /^(Merge |Revert ")/;

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const exists = (ref) => {
  try {
    git("cat-file", "-e", `${ref}^{commit}`);
    return true;
  } catch {
    return false;
  }
};

/** @returns {{ ref: string, subject: string }[]} */
function messages(arg) {
  if (arg === "--datei") {
    const text = fs.readFileSync(process.argv[3], "utf8");
    const subject = text.split("\n").find((line) => line.trim() && !line.startsWith("#")) ?? "";
    return [{ ref: "Nachricht", subject }];
  }
  const [from, to] = arg.split("..");
  // Neuer Branch oder überschriebene Geschichte: dann nur der letzte Commit.
  const range = from && !/^0+$/.test(from) && exists(from) ? `${from}..${to}` : `${to}~1..${to}`;
  const log = exists(`${to}~1`) ? git("log", "--no-merges", "--format=%h%x00%s", range) : "";
  return log
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [ref, subject] = line.split("\0");
      return { ref, subject };
    });
}

if (!process.argv[2]) {
  console.error("Aufruf: node scripts/check-commits.mjs <von>..<bis> | --datei <Datei>");
  process.exit(2);
}
const wrong = messages(process.argv[2]).filter(({ subject }) => !PATTERN.test(subject) && !GIT.test(subject));
for (const { ref, subject } of wrong) console.error(`${ref}: „${subject}“`);
if (wrong.length > 0) {
  console.error(
    `\nCommit-Nachrichten brauchen die Form „<Typ>(<Bereich>): <Beschreibung>“, z. B. „feat(aufgaben): Erledigt-Datum änderbar“.\nTypen: ${TYPES.join(", ")}. Ein ! nach Typ oder Bereich kennzeichnet eine inkompatible Änderung.`,
  );
  process.exit(1);
}
