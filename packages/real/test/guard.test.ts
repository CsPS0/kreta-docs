import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REAL_ACCOUNT_MARKER } from "../src/marker.ts";
import { blockNetwork, createFakeKreta } from "./fake-kreta.ts";

const root = join(import.meta.dir, "..", "..", "..");
const guard = join(root, "packages", "real", "src", "guard-site.ts");
const runGuard = (dir: string) => Bun.spawnSync(["bun", guard, dir], { stdout: "pipe", stderr: "pipe" });
const unblock = blockNetwork();
afterAll(unblock);

const importsOf = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .flatMap((f) => [...readFileSync(join(dir, f), "utf8").matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]!));

describe("the real-account module stays out of the site", () => {
  test("the build guard fails on output that holds the marker, and passes on clean output", () => {
    const dirty = mkdtempSync(join(tmpdir(), "guard-"));
    const clean = mkdtempSync(join(tmpdir(), "guard-"));
    try {
      writeFileSync(join(dirty, "chunk.js"), `var a="${REAL_ACCOUNT_MARKER}";`);
      writeFileSync(join(clean, "chunk.js"), "var a=1;");
      const bad = runGuard(dirty);
      expect(bad.exitCode).toBe(1);
      expect(bad.stderr.toString()).toContain("A valódi fiók modulja bekerült a webhely kimenetébe");
      expect(runGuard(clean).exitCode).toBe(0);
    } finally {
      rmSync(dirty, { recursive: true, force: true });
      rmSync(clean, { recursive: true, force: true });
    }
  });

  test("the site does not depend on it", () => {
    const pkg = JSON.parse(readFileSync(join(root, "apps", "site", "package.json"), "utf8")) as Record<string, unknown>;
    for (const key of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"])
      expect(Object.keys((pkg[key] as Record<string, string> | undefined) ?? {})).not.toContain("@kreta-docs/real");
  });

  test("the site build runs the guard", () => {
    const pkg = JSON.parse(readFileSync(join(root, "apps", "site", "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts.build).toContain("guard-site.ts");
  });

  test("lint refuses importing it in the site", () => {
    const file = join(root, "apps", "site", "src", "guard-probe.ts");
    writeFileSync(file, 'export { REAL_ACCOUNT_MARKER } from "@kreta-docs/real";\n');
    try {
      const run = Bun.spawnSync(["bunx", "eslint", "--format", "json", "src/guard-probe.ts"], { cwd: join(root, "apps", "site"), stdout: "pipe" });
      const rules = (JSON.parse(run.stdout.toString()) as { messages: { ruleId: string }[] }[]).flatMap((r) => r.messages.map((m) => m.ruleId));
      expect(rules).toContain("no-restricted-imports");
    } finally {
      rmSync(file, { force: true });
    }
  }, 60000);

  test("the practice server and the schema do not import it", () => {
    for (const pkg of ["server", "schema"])
      expect(importsOf(join(root, "packages", pkg, "src")).filter((m) => m.startsWith("@kreta-docs/real"))).toEqual([]);
  });

  test("the fake Kréta refuses other hosts, and the test network reaches only this computer", async () => {
    const fake = createFakeKreta();
    await expect(fake.fetch("https://evil.example/x")).rejects.toThrow("not a Kréta host");
    await expect(fetch("https://example.com/")).rejects.toThrow("network blocked");
  });
});
