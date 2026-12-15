// Die Version steht an mehreren Stellen. Laufen sie auseinander, trägt ein Abbild den falschen Tag.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "../src/config.ts";

const read = (file: string) => fs.readFileSync(path.join(import.meta.dirname, "../../..", file), "utf8");

describe("Version", () => {
  it("ist in package.json, App und Docker-Compose dieselbe", () => {
    const { version } = JSON.parse(read("package.json")) as { version: string };
    expect(APP_VERSION).toBe(version);
    expect(read("docker-compose.example.yml")).toContain(`image: niklasbautz/bauplaner:${version}`);
    expect(read("docker-compose.example.yml")).not.toContain(":latest");
    for (const workspace of ["apps/server", "apps/web", "packages/core"]) {
      expect(JSON.parse(read(`${workspace}/package.json`)).version, workspace).toBe(version);
    }
  });

  it("kennt release-please mit allen Fundstellen", () => {
    const { version } = JSON.parse(read("package.json")) as { version: string };
    expect(JSON.parse(read(".release-please-manifest.json"))).toEqual({ ".": version });
    const config = JSON.parse(read("release-please-config.json"));
    const files = config.packages["."]["extra-files"].map((f: string | { path: string }) =>
      typeof f === "string" ? f : f.path,
    );
    expect(files).toEqual(
      expect.arrayContaining(["apps/server/src/config.ts", "docker-compose.example.yml"]),
    );
    expect(read("apps/server/src/config.ts")).toMatch(/APP_VERSION = .*x-release-please-version/);
    expect(read("docker-compose.example.yml")).toMatch(/bauplaner:.*x-release-please-version/);
  });
});
