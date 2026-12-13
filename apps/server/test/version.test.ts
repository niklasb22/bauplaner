import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildInfo } from "../src/version.ts";
import { tempDir } from "./helpers.ts";

describe("Versionsangabe", () => {
  it("nimmt den beim Bauen festgehaltenen Stand", async () => {
    const dir = await tempDir();
    await fs.writeFile(path.join(dir, "version.json"), '{"tag":"0.1","commit":"abc1234567"}');
    expect(buildInfo(dir)).toMatchObject({ tag: "0.1", commit: "abc1234567" });
  });

  it("kommt ohne Git-Repository aus", async () => {
    expect(buildInfo(await tempDir())).toMatchObject({ tag: null, commit: null });
  });

  it("liest Tag und Commit aus Git", async () => {
    const dir = await tempDir();
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args], {
        cwd: dir,
      });
    git("init", "-q");
    git("commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "eins");
    git("tag", "--no-sign", "0.1");
    git("commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "zwei");
    expect(buildInfo(dir)).toMatchObject({ tag: "0.1", commit: expect.stringMatching(/^[0-9a-f]{10}$/) });
  });
});
