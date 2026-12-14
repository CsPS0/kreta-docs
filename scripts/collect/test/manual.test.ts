import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkAdd, loadManual, type Add } from "../src/manual.ts";

const work = mkdtempSync(join(tmpdir(), "collect-manual-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const add = (over: Partial<Add> = {}): Add => ({
  app: "a", group: "mobile", host: "school", path: "/ellenorzo/v3/sajat/Foo", method: "GET", file: "x.ts", line: 2, ...over,
});

describe("loadManual", () => {
  test("a missing file means nothing", () => expect(loadManual(work)).toEqual({ add: [], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] }));

  test("reads both lists", () => {
    writeFileSync(join(work, "manual.yaml"), [
      "add:",
      "  - {app: a, group: mobile, host: school, path: /x/y, method: GET, file: f.ts, line: 3}",
      "ignore:",
      "  - {app: a, file: f.ts, line: 9, reason: a comment}",
    ].join("\n"));
    const m = loadManual(work);
    expect(m.add[0]!.path).toBe("/x/y");
    expect(m.ignore[0]!.reason).toBe("a comment");
  });

  test("every kind of entry that names an excluded file is refused", () => {
    writeFileSync(join(work, "excluded-sources.yaml"), "- {app: a, file: src/secret.js, reason: r}\n");
    const entry = (kind: string, body: string) => writeFileSync(join(work, "manual.yaml"), `${kind}:\n  - ${body}\n`);
    const cases: [string, string][] = [
      ["add", "{app: a, group: mobile, host: school, path: /x, method: GET, file: src/secret.js, line: 1}"],
      ["ignore", "{app: a, file: src/secret.js, line: 9, reason: r}"],
      ["ignoreFiles", "{app: a, file: src/secret.js, reason: r}"],
      ["docFiles", "{app: a, file: src/secret.js, reason: r}"],
      ["appFiles", "{app: a, file: src/secret.js, reason: r}"],
    ];
    for (const [kind, body] of cases) {
      entry(kind, body);
      expect(() => loadManual(work)).toThrow(/points to an excluded source/);
    }
    entry("add", "{app: b, group: mobile, host: school, path: /x, method: GET, file: src/secret.js, line: 1}");
    expect(loadManual(work).add).toHaveLength(1);
    entry("add", "{app: a, group: mobile, host: school, path: /x, method: GET, file: f.ts, line: 1, baseFile: src/secret.js, baseLine: 2}");
    expect(loadManual(work).add).toHaveLength(1); // a base file is only read to check the path, never cited
    rmSync(join(work, "excluded-sources.yaml"));
  });

  test("an unknown key is refused", () => {
    writeFileSync(join(work, "manual.yaml"), "add:\n  - {app: a, group: mobile, host: school, path: /x, method: GET, file: f, line: 1, oops: 1}\n");
    expect(() => loadManual(work)).toThrow(/manual\.yaml/);
  });
});

describe("checkAdd", () => {
  const read = (files: Record<string, string[]>) => (f: string) => files[f] ?? null;
  const never = () => false;

  test("a line that holds the last fixed part passes, ignoring case", () =>
    expect(checkAdd(add(), read({ "x.ts": ["a", "get('SAJAT/foo')"] }), never)).toBeNull());

  test("the base line counts together with the line", () =>
    expect(checkAdd(add({ path: "/api/v1/foo", baseFile: "b.ts", baseLine: 1 }), read({ "x.ts": ["a", "x + 'foo'"], "b.ts": ["'/api/v1'"] }), never)).toBeNull());

  test("a missing file, a line past the end and a line without the path are reported", () => {
    expect(checkAdd(add({ file: "z.ts" }), read({}), never)).toMatch(/does not exist/);
    expect(checkAdd(add({ line: 9 }), read({ "x.ts": ["a"] }), never)).toMatch(/past the end/);
    expect(checkAdd(add(), read({ "x.ts": ["a", "nothing"] }), never)).toMatch(/holds no part/);
  });

  test("a fixed word put in for a variable must appear somewhere in the app", () => {
    const files = { "x.ts": ["a", "get(`/sajat/${kind}`)"] };
    const entry = add({ path: "/sajat/hazifeladatok" });
    expect(checkAdd(entry, read(files), (w) => w === "hazifeladatok")).toBeNull();
    expect(checkAdd(entry, read(files), never)).toMatch(/never uses/);
  });
});
