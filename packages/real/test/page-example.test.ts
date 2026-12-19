import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { confidenceOf, loadDataset } from "@kreta-docs/schema";
import { checkList } from "../src/check.ts";

test("the --vegpont example of /gyakorloszerver/sajat-fiok is one the check adds only when named", () => {
  const root = join(import.meta.dir, "..", "..", "..");
  const page = readFileSync(join(root, "apps", "site", "src", "app", "gyakorloszerver", "sajat-fiok", "page.tsx"), "utf8");
  const example = page.match(/--vegpont ([\w/-]+)/)![1]!;
  const ds = loadDataset(join(root, "data"));
  expect(confidenceOf(ds.endpoints.find((e) => e.id === example)!, ds)).toBe("single");
  const day = new Date("2026-12-15T10:00:00Z");
  expect(checkList(ds, [], day).find((p) => p.endpointId === example)).toHaveProperty("reason", "egy forrás");
  expect(checkList(ds, [example], day).find((p) => p.endpointId === example)).not.toHaveProperty("reason");
});
