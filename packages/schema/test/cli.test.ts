import { expect, test } from "bun:test";
import { join } from "node:path";

const cli = join(import.meta.dir, "..", "src", "cli.ts");
const fixture = (name: string) => join(import.meta.dir, "fixtures", name);

function run(...args: string[]) {
  const p = Bun.spawnSync(["bun", "run", cli, ...args]);
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
}

test("a clean folder prints one line and exits 0", () => {
  const r = run("--data", fixture("valid"));
  expect(r.code).toBe(0);
  expect(r.out.trim().split("\n")).toHaveLength(1);
  expect(r.err).toBe("");
});

test("a problem is printed as one line with its file and exits 1", () => {
  const r = run("--data", fixture("check-bad"));
  expect(r.code).toBe(1);
  expect(r.err.trim().split("\n")).toEqual(['endpoints/mobile/a.yaml: usage[0]: unknown app "ghost"']);
});

test("an app that differs from repos.yaml fails", () => {
  const r = run("--data", fixture("other-commit"));
  expect(r.code).toBe(1);
  expect(r.err.trim().split("\n")).toEqual([expect.stringMatching(/^apps\/demo-app\.yaml: commit is "0{40}", repos\.yaml has "1{40}"$/)]);
});

test("a missing or broken repos.yaml fails", () => {
  for (const name of ["bad-repos", "does-not-exist"]) {
    const r = run("--data", fixture(name));
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/^repos\.yaml: /);
  }
});

test("loader errors are printed the same way, one line each", () => {
  const r = run("--data", fixture("broken"));
  expect(r.code).toBe(1);
  const lines = r.err.trim().split("\n");
  expect(lines.length).toBeGreaterThanOrEqual(2);
  expect(lines.every((l) => /^endpoints\/mobile\/[\w-]+\.yaml: /.test(l))).toBe(true);
});

test("--complete without --group checks every group", () => {
  const r = run("--data", fixture("check-complete"), "--complete");
  expect(r.code).toBe(1);
  expect(r.err).toContain("endpoints/mobile/a.yaml: title is missing");
  expect(r.err).not.toContain("idp/b");
});

test("--complete --group checks only that group", () => {
  expect(run("--data", fixture("check-complete"), "--complete", "--group", "idp").code).toBe(0);
  const r = run("--data", fixture("check-complete"), "--complete", "--group", "mobile");
  expect(r.code).toBe(1);
  expect(r.err).toContain("endpoints/mobile/a.yaml");
});

test("an unknown group prints usage and exits 1", () => {
  const r = run("--complete", "--group", "nope");
  expect(r.code).toBe(1);
  expect(r.err).toContain("Használat:");
});

test("an unknown option prints usage and exits 1", () => {
  const r = run("--frobnicate");
  expect(r.code).toBe(1);
  expect(r.err).toContain("Használat:");
});

test("--group without --complete prints usage and exits 1", () => {
  const r = run("--group", "mobile");
  expect(r.code).toBe(1);
  expect(r.err).toContain("Használat:");
});

test("a missing option value prints usage and exits 1", () => {
  const r = run("--data");
  expect(r.code).toBe(1);
  expect(r.err).toContain("Használat:");
});

test("--complete prints how many endpoints are done", () => {
  const r = run("--data", fixture("check-complete"), "--complete", "--group", "idp");
  expect(r.out).toContain("Végpont: 1 / 1 kész.");
  const m = run("--data", fixture("check-complete"), "--complete", "--group", "mobile");
  expect(m.out).toMatch(/Végpont: 0 \/ \d+ kész\./);
});
test("evidence and manual entries that point to an excluded file fail, naming endpoint and app but no file", () => {
  const r = run("--data", fixture("excluded"));
  expect(r.code).toBe(1);
  expect(r.err.trim().split("\n")).toEqual([
    "endpoints/mobile/a.yaml: usage[0] (alpha): evidence[1] points to an excluded source",
    "manual.yaml: add[0] (alpha): points to an excluded source",
    "manual.yaml: appFiles[0] (alpha): points to an excluded source",
  ]);
});
