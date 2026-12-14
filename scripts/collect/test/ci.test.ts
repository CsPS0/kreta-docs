import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..", "..");
const ci = readFileSync(join(root, ".github", "workflows", "ci.yml"), "utf8");
const commands = ci.split("\n").filter((l) => l.trim().startsWith("- run:")).map((l) => l.replace(/^\s*- run: /, ""));

test("every action is pinned to a full commit hash with the version as a comment", () => {
  const uses = ci.split("\n").filter((l) => l.includes("uses:"));
  expect(uses.length).toBeGreaterThanOrEqual(3);
  for (const line of uses) expect(line).toMatch(/uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d/);
});

test("the workflow can only read and has no secrets", () => {
  expect(ci).toMatch(/permissions:\n {2}contents: read/);
  expect(ci).not.toMatch(/secrets\.|pull_request_target|contents: write/);
});

test("it downloads no repository, sends nothing to Kréta and deploys nothing", () => {
  expect(commands.join("\n")).not.toMatch(/collect (fetch|report)|git clone|vercel|curl|e-kreta\.hu/i);
});

test("the build runs before the tests, which read it", () => {
  expect(commands.indexOf("bun run build")).toBeGreaterThan(-1);
  expect(commands.indexOf("bun run build")).toBeLessThan(commands.indexOf("bun test"));
});

test("bun and node are pinned, and a newer push cancels the older run", () => {
  expect(ci).toContain("bun-version-file: .bun-version");
  expect(readFileSync(join(root, ".bun-version"), "utf8").trim()).toMatch(/^\d+\.\d+\.\d+$/);
  expect(ci).toMatch(/node-version: "?\d+/);
  expect(ci).toMatch(/concurrency:\n {2}group: .+\n {2}cancel-in-progress: true/);
});
