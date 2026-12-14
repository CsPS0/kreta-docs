import { expect, test } from "bun:test";
import { join, resolve } from "node:path";
import { dataRoot, getData } from "@/lib/data";

const REPO = resolve(import.meta.dir, "../../..");

test("finds the repository's data folder from the site and from the root", () => {
  expect(dataRoot({}, join(REPO, "apps/site"))).toBe(join(REPO, "data"));
  expect(dataRoot({}, REPO)).toBe(join(REPO, "data"));
});

test("KRETA_DOCS_DATA points it to another folder", () =>
  expect(dataRoot({ KRETA_DOCS_DATA: "fixtures" }, REPO)).toBe(join(REPO, "fixtures")));

test("says what is wrong when there is no data folder", () =>
  expect(() => dataRoot({}, resolve("/"))).toThrow("KRETA_DOCS_DATA"));

test("loads the data once", () => {
  expect(getData().endpoints.length).toBeGreaterThan(0);
  expect(getData()).toBe(getData());
});
