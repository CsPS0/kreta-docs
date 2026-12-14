import { afterAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Dataset, Endpoint } from "@kreta-docs/schema";
import type { Hit } from "../src/extract.ts";
import { report, reportText, scanNewest, type Found } from "../src/report.ts";
import { fetchNewest } from "../src/repos.ts";

const endpoint = (path: string, evidence: { file: string; line: number }[], over: Partial<Endpoint> = {}): Endpoint => ({
  id: "mobile/x", group: "mobile", host: "school", path, address: "confirmed", quirks: [], reviewed: false, verified: null,
  operations: [], sources: [], usage: [{ app: "alpha", method: "unknown", state: "unchecked", evidence }], ...over,
});
const ds = (...endpoints: Endpoint[]): Dataset =>
  ({ endpoints, apps: [], sources: [], fields: [], leftOut: [], excluded: [], manualFiles: [] });
const hit = (raw: string, file: string, line: number, commented = false): Hit => ({ raw, file, line, commented, doc: false });
const url = (path: string) => `https://klik.e-kreta.hu${path}`;
const found = (...hits: Hit[]): Found[] => [{ app: "alpha", repo: "o/alpha", hits }];
const old = ds(endpoint("/ellenorzo/V3/Sajat/Ertekelesek", [{ file: "api.js", line: 2 }]));

describe("report", () => {
  test("nothing changed", () => {
    expect(report(old, found(hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 2)))).toEqual({ added: [], gone: [], changed: [] });
  });

  test("a new path is added", () => {
    const r = report(old, found(
      hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 2),
      hit(url("/ellenorzo/V3/Sajat/Uj"), "api.js", 9),
    ));
    expect(r.added).toEqual(["alpha: mobile school/ellenorzo/V3/Sajat/Uj"]);
    expect(r.gone).toEqual([]);
  });

  test("a path that another app already documents is not new", () => {
    const other = ds(endpoint("/ellenorzo/V3/Sajat/Ertekelesek", [{ file: "api.js", line: 2 }], {
      usage: [{ app: "beta", method: "unknown", state: "unchecked", evidence: [{ file: "b.js", line: 1 }] }],
    }));
    expect(report(other, found(hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 2))).added).toEqual([]);
  });

  test("a path no longer in the newest code is gone", () => {
    const r = report(old, found(hit(url("/ellenorzo/V3/Sajat/Mas"), "api.js", 2)));
    expect(r.gone).toEqual(["alpha: mobile school/ellenorzo/V3/Sajat/Ertekelesek"]);
  });

  test("a commented-out address does not count as new or as still there", () => {
    const r = report(old, found(hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 2, true), hit(url("/ellenorzo/V3/Sajat/Uj"), "api.js", 3, true)));
    expect(r.added).toEqual([]);
    expect(r.gone).toEqual(["alpha: mobile school/ellenorzo/V3/Sajat/Ertekelesek"]);
  });

  test("a moved line is changed", () => {
    const r = report(old, found(hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 7)));
    expect(r.changed).toEqual(["alpha: mobile school/ellenorzo/V3/Sajat/Ertekelesek api.js:2"]);
    expect(r.gone).toEqual([]);
  });

  test("a hand-written entry that still holds counts as found, a commented one does not", () => {
    const add = { app: "alpha", group: "mobile", host: "school", path: "/ellenorzo/V3/Sajat/Ertekelesek", method: "GET", file: "api.js", line: 2 } as const;
    expect(report(old, [{ app: "alpha", repo: "o/alpha", hits: [], manual: [add] }]).gone).toEqual([]);
    expect(report(old, [{ app: "alpha", repo: "o/alpha", hits: [], manual: [{ ...add, commented: true }] }]).gone).toHaveLength(1);
  });

  test("an app that was not read is left alone", () => {
    expect(report(old, [])).toEqual({ added: [], gone: [], changed: [] });
  });

  test("usage without a checked state is not compared", () => {
    const docs = ds(endpoint("/ellenorzo/V3/Sajat/Ertekelesek", [], {
      usage: [{ app: "alpha", method: "unknown", state: "docs-only", evidence: [{ file: "README.md", line: 4 }] }],
    }));
    expect(report(docs, found(hit(url("/ellenorzo/V3/Sajat/Mas"), "api.js", 2))).gone).toEqual([]);
  });
});

describe("reportText", () => {
  test("groups by app in Hungarian and says when nothing changed", () => {
    const text = reportText({ added: ["alpha: mobile school/a"], gone: [], changed: ["beta: mobile school/b x.js:3"] }, []);
    expect(text).toContain("alpha");
    expect(text).toContain("Új címek");
    expect(text).toContain("Mozgott sorok");
    expect(reportText({ added: [], gone: [], changed: [] }, [])).toContain("Nincs változás");
  });

  test("names a repository that could not be read", () => {
    expect(reportText({ added: [], gone: [], changed: [] }, [{ slug: "gone-app", reason: "x" }])).toContain("gone-app");
  });
});

describe("scanNewest", () => {
  const work = mkdtempSync(join(tmpdir(), "collect-report-"));
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  test("reads the folders, never an excluded file, and changes no file", () => {
    mkdirSync(join(work, "alpha"), { recursive: true });
    writeFileSync(join(work, "alpha", "api.js"), `get("${url("/ellenorzo/V3/Sajat/Uj")}");\n`);
    writeFileSync(join(work, "alpha", "secret.js"), `get("${url("/ellenorzo/V3/Sajat/Titok")}");\n`);
    const before = readFileSync(join(work, "alpha", "api.js"), "utf8");
    const data = ds();
    data.excluded = [{ app: "alpha", file: "secret.js", reason: "r" } as never];
    writeFileSync(join(work, "alpha", "base.js"), `const b = "/api/Rel";\nget(b + "/ellenorzo/Rel");\n`);
    const manual = { add: [
      { app: "alpha", group: "mobile", host: "school", path: "/ellenorzo/Rel", method: "GET", file: "base.js", line: 2 },
      { app: "alpha", group: "mobile", host: "school", path: "/ellenorzo/Nope", method: "GET", file: "base.js", line: 2 },
      { app: "alpha", group: "mobile", host: "school", path: "/ellenorzo/Titok", method: "GET", file: "secret.js", line: 1 },
    ], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] } as never;
    const [one] = scanNewest(data, [{ slug: "alpha", repo: "o/alpha", url: "u", commit: "a".repeat(40) }], work, manual);
    expect(one!.hits.map((h) => h.file)).toEqual(["api.js"]);
    expect(one!.manual!.map((a) => a.path)).toEqual(["/ellenorzo/Rel"]);
    expect(readdirSync(join(work, "alpha")).sort()).toEqual(["api.js", "base.js", "secret.js"]);
    expect(readFileSync(join(work, "alpha", "api.js"), "utf8")).toBe(before);
  });
});

describe("command line", () => {
  test("report takes --only and keeps its own folder apart from repos", async () => {
    const { parseArgs } = await import("../src/import.ts");
    const a = parseArgs(["report", "--only", "pala"]);
    expect(a.command).toBe("report");
    expect(a.only).toBe("pala");
    expect(a.newest).not.toBe(a.cache);
    expect(a.newest).toContain("newest");
  });
});

describe("fetchNewest", () => {
  const work = mkdtempSync(join(tmpdir(), "collect-newest-"));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });

  test("takes the newest commit, again after the repository moved on", async () => {
    const origin = join(work, "origin");
    mkdirSync(origin);
    git(origin, "init", "-q");
    writeFileSync(join(origin, "a.txt"), "one\n");
    git(origin, "add", ".");
    git(origin, "commit", "-q", "-m", "one");
    const entry = { slug: "alpha", repo: "o/alpha", url: origin, commit: "a".repeat(40) };
    const dir = await fetchNewest(entry, join(work, "cache"));
    expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("one\n");
    writeFileSync(join(origin, "a.txt"), "two\n");
    git(origin, "commit", "-q", "-am", "two");
    await fetchNewest(entry, join(work, "cache"));
    expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("two\n");
  });

  test("refuses an unsafe slug or address", async () => {
    await expect(fetchNewest({ slug: "../x", repo: "o/x", url: "u", commit: "a".repeat(40) }, work)).rejects.toThrow(/slug/);
    await expect(fetchNewest({ slug: "x", repo: "o/x", url: "--upload-pack=x", commit: "a".repeat(40) }, work)).rejects.toThrow(/url/);
  });
});
