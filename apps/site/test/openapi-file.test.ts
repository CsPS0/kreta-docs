import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { toOpenApi } from "@kreta-docs/schema";
import { getData } from "@/lib/data";

test("the built /openapi.json is the whole dataset", () => {
  const built = JSON.parse(readFileSync(join(import.meta.dir, "..", "out", "openapi.json"), "utf8"));
  expect(built).toEqual(JSON.parse(JSON.stringify(toOpenApi(getData()))));
});
