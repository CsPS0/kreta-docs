import { afterAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadDataset, type Dataset, type Endpoint } from "@kreta-docs/schema";
import type { Hit } from "../src/extract.ts";
import { loadManual } from "../src/manual.ts";
import { report, reportRules, reportText, runReport, scanNewest, type Found } from "../src/report.ts";
import { fetchNewest, loadRepos } from "../src/repos.ts";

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
    expect(r.added).toEqual(["alpha: mobile {school}/ellenorzo/v3/sajat/uj"]);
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
    expect(r.gone).toEqual(["alpha: mobile {school}/ellenorzo/v3/sajat/ertekelesek"]);
  });

  test("a commented-out address is new like the importer takes it, but does not keep a live usage", () => {
    const r = report(old, found(hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 2, true), hit(url("/ellenorzo/V3/Sajat/Uj"), "api.js", 3, true)));
    expect(r.added).toEqual(["alpha: mobile {school}/ellenorzo/v3/sajat/uj"]);
    expect(r.gone).toEqual(["alpha: mobile {school}/ellenorzo/v3/sajat/ertekelesek"]);
  });

  test("a defined-only usage is gone only when no line at all, commented or not, holds the address", () => {
    const only = ds(endpoint("/ellenorzo/V3/Sajat/Ertekelesek", [{ file: "api.js", line: 2 }], {
      usage: [{ app: "alpha", method: "unknown", state: "defined-only", evidence: [{ file: "api.js", line: 2 }] }],
    }));
    expect(report(only, found(hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 2, true)))).toEqual({ added: [], gone: [], changed: [] });
    expect(report(only, found(hit(url("/ellenorzo/V3/Sajat/Mas"), "api.js", 2)), undefined).gone).toHaveLength(1);
  });

  test("a hit the importer skips is no new address, but still holds a hand-written usage", () => {
    const skipped = hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 2);
    expect(report(old, [{ app: "alpha", repo: "o/alpha", hits: [], ignored: [skipped] }])).toEqual({ added: [], gone: [], changed: [] });
    const fresh = hit(url("/ellenorzo/V3/Sajat/Uj"), "api.js", 9);
    expect(report(old, [{ app: "alpha", repo: "o/alpha", hits: [skipped], ignored: [fresh] }]).added).toEqual([]);
  });

  test("a left-out address is not new", () => {
    const rules = { leftOut: new Set(["{school}/ellenorzo/v3/sajat/uj"]), corrections: [] };
    expect(report(old, found(hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 2), hit(url("/ellenorzo/V3/Sajat/Uj"), "api.js", 9)), rules).added).toEqual([]);
  });

  test("a corrected address is not new, and counts as the endpoints it went to", () => {
    const fixedTo = ds(endpoint("/ellenorzo/V3/Sajat/Ertekelesek", [{ file: "api.js", line: 2 }], { id: "mobile/sajat-ertekelesek" }));
    const rules = { leftOut: new Set<string>(), corrections: [{ from: "{school}/ellenorzo/v3/sajat/cut", to: ["mobile/sajat-ertekelesek"], reason: "r" }] };
    expect(report(fixedTo, found(hit(url("/ellenorzo/V3/Sajat/Cut"), "api.js", 2)), rules)).toEqual({ added: [], gone: [], changed: [] });
  });

  test("moved lines are one line per file with the count", () => {
    const two = ds(
      endpoint("/ellenorzo/V3/Sajat/Ertekelesek", [{ file: "api.js", line: 2 }]),
      endpoint("/ellenorzo/V3/Sajat/Mas", [{ file: "api.js", line: 3 }], { id: "mobile/y" }),
    );
    const r = report(two, found(hit(url("/ellenorzo/V3/Sajat/Ertekelesek"), "api.js", 7), hit(url("/ellenorzo/V3/Sajat/Mas"), "api.js", 8)));
    expect(r.changed).toEqual(["alpha: api.js: 2 cím sora elmozdult"]);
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
  test("groups by app, then by kind, in Hungarian, and says when nothing changed", () => {
    const text = reportText({ added: ["alpha: mobile school/a"], gone: ["alpha: mobile school/g"], changed: ["beta: x.js: 1 cím sora elmozdult"] }, []);
    expect(text.indexOf("alpha")).toBeLessThan(text.indexOf("Új címek"));
    expect(text.indexOf("Új címek")).toBeLessThan(text.indexOf("Már nem található"));
    expect(text.indexOf("Már nem található")).toBeLessThan(text.indexOf("beta"));
    expect(text).toContain("Elmozdult sorok");
    expect(reportText({ added: [], gone: [], changed: [] }, [])).toContain("Nincs változás");
  });

  test("names a repository that could not be read, and does not claim there was no change when nothing was read", () => {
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

  test("--newest is only for report, and never at or inside <cache>/repos", async () => {
    const { parseArgs, UsageError, cacheRoot } = await import("../src/import.ts");
    expect(() => parseArgs(["fetch", "--newest", "x"])).toThrow(UsageError);
    expect(() => parseArgs(["evidence", "--newest", "x"])).toThrow(/nem használható/);
    const repos = join(cacheRoot(), "repos");
    for (const bad of [
      repos, join(repos, "pala"), repos.toUpperCase(), repos.replaceAll("\\", "/"), join(repos, "..", "repos", "x"), `${repos}/./a/../b`,
      ...(process.platform === "win32" ? [repos.replaceAll("/", "\\")] : []), // elsewhere a backslash is a letter like any other
    ]) expect(() => parseArgs(["report", "--newest", bad])).toThrow(/repos/);
    expect(parseArgs(["report", "--newest", join(cacheRoot(), "elsewhere")]).newest).toContain("elsewhere");
  });

  test("--newest may not lead to the pinned checkouts through a link", async () => {
    const { parseArgs } = await import("../src/import.ts");
    const work = mkdtempSync(join(tmpdir(), "collect-args-"));
    try {
      mkdirSync(join(work, "repos"));
      symlinkSync(work, join(work, "link"), "junction");
      const args = (newest: string) => ["report", "--cache", join(work, "repos"), "--newest", newest];
      expect(() => parseArgs(args(join(work, "link", "repos")))).toThrow(/repos/);
      expect(() => parseArgs(args(join(work, "link", "repos", "new")))).toThrow(/repos/);
      expect(parseArgs(args(join(work, "link", "newest"))).newest).toContain("newest");
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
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


const root = join(import.meta.dir, "..", "..", "..");
const cacheRepos = join(process.env.KRETA_DOCS_CACHE?.trim() ? process.env.KRETA_DOCS_CACHE : join(root, ".cache"), "repos");

describe("nothing changed", () => {
  test("the pinned checkouts taken as the newest code give an empty report", () => {
    if (!existsSync(cacheRepos)) return;
    const data = join(root, "data");
    const dataset = loadDataset(data);
    const repos = loadRepos(data).filter((r) => existsSync(join(cacheRepos, r.slug)));
    expect(repos.length).toBeGreaterThan(0);
    expect(report(dataset, scanNewest(dataset, repos, cacheRepos, loadManual(data)), reportRules(data, dataset)))
      .toEqual({ added: [], gone: [], changed: [] });
  }, 60_000);
});

describe("runReport", () => {
  const work = mkdtempSync(join(tmpdir(), "collect-run-"));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  const snapshot = (dir: string): string =>
    readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name)).sort().map((f) => `${f}\n${readFileSync(f, "utf8")}`).join("\n");

  test("fetches into its own folder, leaves data/ and the pinned checkouts alone, prints and exits 0", async () => {
    const data = join(work, "data");
    cpSync(join(root, "data"), data, { recursive: true });
    mkdirSync(join(work, "cache", "repos", "pala"), { recursive: true });
    writeFileSync(join(work, "cache", "repos", "pala", "marker.txt"), "pinned\n");
    const before = snapshot(data) + snapshot(join(work, "cache", "repos"));
    const lines: string[] = [];
    const code = await runReport(
      { data, newest: join(work, "cache", "newest"), only: "pala" },
      { fetchOne: async (e, dir) => { mkdirSync(join(dir, e.slug), { recursive: true }); return join(dir, e.slug); }, log: (l) => lines.push(l) },
    );
    expect(code).toBe(0);
    expect(existsSync(join(work, "cache", "newest", "pala"))).toBe(true);
    expect(snapshot(data) + snapshot(join(work, "cache", "repos"))).toBe(before);
    expect(lines.join("\n")).toContain("Már nem található");
  });

  test("a repository that cannot be fetched is reported and the run goes on", async () => {
    const data = join(work, "data");
    const lines: string[] = [];
    const code = await runReport(
      { data, newest: join(work, "cache2") },
      { fetchOne: async (e, dir) => { if (e.slug === "pala") throw new Error("gone"); mkdirSync(join(dir, e.slug), { recursive: true }); return dir; }, log: (l) => lines.push(l) },
    );
    expect(code).toBe(0);
    expect(lines.join("\n")).toContain("Nem olvasható tároló: pala");
  }, 60_000);

  test("when no repository could be read it says so and exits non-zero", async () => {
    const lines: string[] = [];
    const code = await runReport(
      { data: join(work, "data"), newest: join(work, "cache3"), only: "pala" },
      { fetchOne: async () => { throw new Error("offline"); }, log: (l) => lines.push(l) },
    );
    expect(code).not.toBe(0);
    expect(lines.join("\n")).toContain("Nem olvastunk be egy tárolót sem.");
    expect(lines.join("\n")).not.toContain("Nincs változás");
  });
});
