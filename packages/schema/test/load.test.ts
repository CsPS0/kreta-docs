import { expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "../src/index.ts";

const fixture = (name: string) => join(import.meta.dir, "fixtures", name);

test("loads a valid folder", () => {
  const ds = loadDataset(fixture("valid"));
  expect(ds.endpoints[0]!.id).toBe("mobile/sajat-ertekelesek");
  expect(ds.endpoints[0]!.operations).toHaveLength(1);
  expect(ds.apps.map((a) => a.slug)).toEqual(["demo-app"]);
  expect(ds.sources).toHaveLength(1);
  expect(ds.fields).toHaveLength(1);
  expect(ds.leftOut).toHaveLength(1);
});

test("reports every broken file at once, with file and key", () => {
  expect(() => loadDataset(fixture("broken"))).toThrow(
    /bad-method\.yaml.*operations.*method[\s\S]*extra-key\.yaml/,
  );
});

test("the id must match the file's folder and name", () => {
  expect(() => loadDataset(fixture("wrong-id"))).toThrow(/id/);
});

test("unknown keys are errors and name the key", () => {
  expect(() => loadDataset(fixture("broken"))).toThrow(/extra-key\.yaml.*surprise/);
});

test("a missing folder is an empty dataset", () => {
  const ds = loadDataset(fixture("does-not-exist"));
  expect(ds).toEqual({ endpoints: [], apps: [], sources: [], fields: [], leftOut: [] });
});
