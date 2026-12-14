import { afterAll, expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkCompleteByEndpoint, checkDataset, loadDataset } from "@kreta-docs/schema";
import { parse } from "yaml";

const root = join(import.meta.dir, "..", "..", "..");
const work = mkdtempSync(join(tmpdir(), "collect-contributing-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const guide = readFileSync(join(root, "CONTRIBUTING.md"), "utf8");
const example = /```yaml\n([\s\S]*?)```/.exec(guide)?.[1];

test("CONTRIBUTING.md holds an example data file", () => {
  expect(example).toBeDefined();
});

test("the example passes the check and the complete check, once put where its own file stands", () => {
  const entry = parse(example!) as { id: string; group: string };
  const real = join(root, "data", "endpoints", entry.group, `${entry.id.split("/")[1]}.yaml`);
  expect(existsSync(real)).toBe(true); // a trimmed real file, not an invented one

  const data = join(work, "data");
  cpSync(join(root, "data"), data, { recursive: true });
  writeFileSync(join(data, "endpoints", entry.group, `${entry.id.split("/")[1]}.yaml`), example!);

  const ds = loadDataset(data);
  expect(ds.endpoints.some((e) => e.id === entry.id)).toBe(true);
  expect(checkDataset(ds).map((p) => `${p.file}: ${p.message}`)).toEqual([]);
  const mine = checkCompleteByEndpoint(ds, entry.group as never).filter((r) => r.id === entry.id);
  expect(mine).toHaveLength(1);
  expect(mine[0]!.problems.map((p) => p.message)).toEqual([]);
});
