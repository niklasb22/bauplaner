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
  });
});
