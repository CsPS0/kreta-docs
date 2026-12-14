import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..", "..");
const ci = readFileSync(join(root, ".github", "workflows", "ci.yml"), "utf8");

test("every action is pinned to a full commit hash with the version as a comment", () => {
  const uses = ci.split("\n").filter((l) => l.includes("uses:"));
  expect(uses.length).toBeGreaterThan(0);
  for (const line of uses) expect(line).toMatch(/uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d/);
});

test("the workflow can only read, has no secrets and does not download repositories or deploy", () => {
  expect(ci).toMatch(/permissions:\n {2}contents: read/);
  expect(ci).not.toMatch(/secrets\.|git clone|collect fetch|collect report|vercel|e-kreta\.hu/i);
});

test("the bun version comes from .bun-version, which exists", () => {
  expect(ci).toContain("bun-version-file: .bun-version");
  expect(readFileSync(join(root, ".bun-version"), "utf8").trim()).toMatch(/^\d+\.\d+\.\d+$/);
});

test("it runs every check once, build before test", () => {
  const steps = ci.split("\n").filter((l) => l.trim().startsWith("- run:")).map((l) => l.replace(/^\s*- run: /, ""));
  expect(steps).toEqual([
    "bun install --frozen-lockfile", "bun run typecheck", "bun run lint", "bun run check", "bun run check --complete",
    "bun run build", "bun test", "node apps/site/scripts/check-contrast.mjs",
  ]);
});
