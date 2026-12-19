import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EvidenceSchema, isCanonicalFile, loadDataset } from "../src/index.ts";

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
  expect(() => loadDataset(fixture("wrong-id"))).toThrow(/real-name\.yaml: id: expected "mobile\/real-name"/);
});

test("unknown keys are errors and name the key", () => {
  expect(() => loadDataset(fixture("broken"))).toThrow(/extra-key\.yaml.*surprise/);
});

test("a missing folder is an empty dataset", () => {
  const ds = loadDataset(fixture("does-not-exist"));
  expect(ds).toEqual({ endpoints: [], apps: [], sources: [], fields: [], fieldFiles: {}, leftOut: [], history: [], excluded: [], manualFiles: [] });
});

test("history.yaml is read in the order of the file", () => {
  expect(loadDataset(fixture("order")).history).toEqual([
    { date: "2022-11", kind: "api", title: "Második", text: "Szöveg.", apps: ["demo-app"], note: "Megjegyzés.",
      sources: [{ title: "Forrás", url: "https://example.invalid/b", readOn: "2026-01-01" }] },
    { date: "2022", kind: "kreta", title: "Első", text: "Szöveg.",
      sources: [{ title: "Forrás", url: "https://example.invalid/a", readOn: "2026-01-01" }] },
  ]);
});

test("a history entry needs a known kind, a source and no extra key", () => {
  const load = () => loadDataset(fixture("bad-history"));
  expect(load).toThrow(/history\.yaml: 0\.kind/);
  expect(load).toThrow(/history\.yaml: 0\.sources/);
  expect(load).toThrow(/history\.yaml: 1.*surprise/);
});

test("the group must match the folder", () => {
  expect(() => loadDataset(fixture("wrong-group"))).toThrow(
    /endpoints\/mobile\/x\.yaml: group: expected "mobile".*"idp"/,
  );
});

test("the app slug must match the file name", () => {
  expect(() => loadDataset(fixture("wrong-slug"))).toThrow(
    /apps\/real-name\.yaml: slug: expected "real-name".*"other-name"/,
  );
});

test("output order is by code point, not by locale or OS", () => {
  const ds = loadDataset(fixture("order"));
  expect(ds.endpoints.map((e) => e.id)).toEqual(["idp/a", "mobile/b"]);
  expect(ds.apps.map((a) => a.slug)).toEqual(["Zed", "alpha"]);
});

test("a malformed YAML file is reported with its path", () => {
  expect(() => loadDataset(fixture("malformed"))).toThrow(/endpoints\/mobile\/bad\.yaml: \(file\)/);
});

test("repos.yaml is not part of the dataset and is ignored", () => {
  expect(() => loadDataset(fixture("bad-repos"))).not.toThrow();
});

test("a file that does not end in .yaml is reported, not skipped", () => {
  expect(() => loadDataset(fixture("unexpected-file"))).toThrow(
    /endpoints\/mobile\/a\.yml[\s\S]*apps\/b\.yml/,
  );
});

test("field lists are read from fields/*.yaml", () => {
  const ds = loadDataset(fixture("valid"));
  expect(ds.fields.map((f) => f.name)).toEqual(["Demo"]);
  expect(ds.fieldFiles).toEqual({ Demo: "fields/mobile.yaml" });
});

test("a field list name used in two files is an error naming both files", () => {
  expect(() => loadDataset(fixture("dup-fields"))).toThrow(
    /fields\/mobile\.yaml: Same.*fields\/legacy\.yaml/,
  );
});

test("an excluded source with a wildcard is refused", () => {
  expect(() => loadDataset(join(import.meta.dir, "fixtures", "excluded-wild"))).toThrow(/excluded-sources\.yaml: 0\.file/);
});

test("excluded sources and the files manual.yaml names are loaded", () => {
  const ds = loadDataset(join(import.meta.dir, "fixtures", "excluded"));
  expect(ds.excluded).toEqual([{ app: "alpha", file: "src/skipped.js", reason: "Nem alkalmas forrásnak, ezért nincs rá hivatkozás." }]);
  expect(ds.manualFiles).toEqual([
    { app: "alpha", file: "src/skipped.js", where: "add[0]" },
    { app: "alpha", file: "src/other.js", where: "ignore[0]" },
    { app: "alpha", file: "src/skipped.js", where: "appFiles[0]" },
  ]);
});

test("only canonical file paths are accepted", () => {
  for (const ok of ["a.js", "src/a/b.rs", "A b/c.d"]) expect(isCanonicalFile(ok)).toBe(true);
  for (const bad of ["", "/a", "./a", "a//b", "a/../b", "..", "a\\b", "a/", "a/./b"]) expect(isCanonicalFile(bad)).toBe(false);
  expect(EvidenceSchema.safeParse({ file: "./a.js", line: 1 }).success).toBe(false);
  expect(EvidenceSchema.safeParse({ file: "a.js", line: 1 }).success).toBe(true);
});

const tmp = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "schema-load-"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
};

test("a non-canonical path in the excluded list or in manual.yaml is refused", () => {
  expect(() => loadDataset(tmp({ "excluded-sources.yaml": "- {app: a, file: ./x.js, reason: r}\n" }))).toThrow(/excluded-sources\.yaml/);
  expect(() => loadDataset(tmp({ "manual.yaml": "ignoreFiles:\n  - {app: a, file: /x.js, reason: r}\n" }))).toThrow(/manual\.yaml: ignoreFiles\[0\]/);
  expect(() => loadDataset(tmp({ "manual.yaml": "add:\n  - {app: a, file: x.js, baseFile: a//b.js}\n" }))).toThrow(/manual\.yaml: add\[0\]/);
});

test("a broken manual.yaml is an error, not silence", () => {
  expect(() => loadDataset(tmp({ "manual.yaml": "add: [\n" }))).toThrow(/manual\.yaml/);
  expect(() => loadDataset(tmp({ "manual.yaml": "add: 3\n" }))).toThrow(/manual\.yaml: add/);
  expect(() => loadDataset(tmp({ "manual.yaml": "add:\n  - {file: x.js}\n" }))).toThrow(/manual\.yaml: add\[0\]/);
});
