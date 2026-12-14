import { afterAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Dataset, Endpoint, Evidence } from "@kreta-docs/schema";
import { checkAccounted, checkApps, checkCodeRefs, checkEvidence, checkExcludedFiles, checkManual } from "../src/evidence.ts";
import type { Manual } from "../src/manual.ts";

const work = mkdtempSync(join(tmpdir(), "collect-evidence-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const repoDir = join(work, "repos");
const put = (rel: string, text: string) => {
  mkdirSync(dirname(join(repoDir, rel)), { recursive: true });
  writeFileSync(join(repoDir, rel), text);
};
put("alpha/api.js", `// top\nget("https://klik.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek");\n`);

const endpoint = (evidence: Evidence[], over: Partial<Endpoint> = {}): Endpoint => ({
  id: "mobile/sajat-ertekelesek", group: "mobile", host: "school", path: "/ellenorzo/V3/Sajat/Ertekelesek",
  address: "confirmed", quirks: [], reviewed: false, verified: null, operations: [], sources: [],
  usage: [{ app: "alpha", method: "unknown", state: "unchecked", evidence }], ...over,
});
const ds = (e: Endpoint): Dataset => ({ endpoints: [e], apps: [], sources: [], fields: [], leftOut: [], excluded: [], manualFiles: [] });
const check = (evidence: Evidence[], over: Partial<Endpoint> = {}) =>
  checkEvidence(ds(endpoint(evidence, over)), repoDir, [{ slug: "alpha", repo: "o/alpha", commit: "a".repeat(40) }])
    .map((p) => p.message).filter((m) => !m.includes("commit"));

describe("checkEvidence", () => {
  test("a line that holds the endpoint is fine", () => expect(check([{ file: "api.js", line: 2 }])).toEqual([]));

  test("the spelling of the path does not matter", () =>
    expect(check([{ file: "api.js", line: 2 }], { path: "/ellenorzo/v3/sajat/ertekelesek" })).toEqual([]));

  test("a missing file", () =>
    expect(check([{ file: "nope.js", line: 1 }])).toEqual([expect.stringContaining("nope.js")]));

  test("a line past the end", () =>
    expect(check([{ file: "api.js", line: 99 }])).toEqual([expect.stringContaining("api.js:99")]));

  test("a line that holds another endpoint or none", () => {
    expect(check([{ file: "api.js", line: 1 }])).toEqual([expect.stringContaining("api.js:1")]);
    expect(check([{ file: "api.js", line: 2 }], { path: "/ellenorzo/V3/Sajat/Other" })).toEqual([expect.stringContaining("api.js:2")]);
  });

  test("a repository that is not checked out is one problem, not one per line", () => {
    const e = endpoint([{ file: "a.js", line: 1 }, { file: "a.js", line: 2 }]);
    e.usage[0]!.app = "ghost";
    const problems = checkEvidence(ds(e), repoDir, [{ slug: "ghost", repo: "o/ghost", commit: "a".repeat(40) }]);
    expect(problems.length).toBe(1);
    expect(problems[0]!.message).toContain("ghost");
  });

  test("a web page is only checked for its form", () => {
    expect(check([{ url: "https://docs.rs/ekreta/0.4.5/src/ekreta/a.rs.html#9", readOn: "2026-12-13" }])).toEqual([]);
    expect(check([{ url: "not a url", readOn: "2026-12-13" }])).toEqual([expect.stringContaining("not a url")]);
    expect(check([{ url: "http://docs.rs/x", readOn: "2026-12-13" }])).toEqual([expect.stringContaining("http://docs.rs/x")]);
    expect(check([{ url: "https://docs.rs/x", readOn: "yesterday" }])).toEqual([expect.stringContaining("readOn")]);
  });

  test("a checkout that is not at the pinned commit", () => {
    const dir = join(repoDir, "beta");
    mkdirSync(dir, { recursive: true });
    const git = (...a: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: dir, encoding: "utf8" }).trim();
    git("init", "-q");
    writeFileSync(join(dir, "api.js"), `get("https://klik.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek");\n`);
    git("add", "api.js");
    git("commit", "-q", "-m", "one");
    const head = git("rev-parse", "HEAD");
    const e = endpoint([{ file: "api.js", line: 1 }]);
    e.usage[0]!.app = "beta";
    expect(checkEvidence(ds(e), repoDir, [{ slug: "beta", repo: "o/beta", commit: head }])).toEqual([]);
    const problems = checkEvidence(ds(e), repoDir, [{ slug: "beta", repo: "o/beta", commit: "b".repeat(40) }]);
    expect(problems.map((p) => p.message)).toEqual([expect.stringContaining("commit")]);
  });

  test("the repository list defaults to the dataset's apps", () => {
    const d = ds(endpoint([{ file: "api.js", line: 2 }]));
    d.apps = [{ slug: "alpha", repo: "o/alpha", commit: "a".repeat(40) } as never];
    expect(checkEvidence(d, repoDir).filter((p) => !p.message.includes("commit"))).toEqual([]);
  });
});

describe("checkEvidence: state against the lines", () => {
  put("alpha/live.js", `get("https://klik.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek");\n`);
  put("alpha/dead.js", `// get("https://klik.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek");\n`);
  const withState = (state: "unchecked" | "called" | "defined-only" | "docs-only", evidence: Evidence[]) => {
    const e = endpoint(evidence);
    e.usage[0]!.state = state;
    return checkEvidence(ds(e), repoDir, [{ slug: "alpha", repo: "o/alpha", commit: "a".repeat(40) }])
      .map((p) => p.message).filter((m) => !m.includes("commit"));
  };
  const live: Evidence = { file: "live.js", line: 1 };
  const dead: Evidence = { file: "dead.js", line: 1 };

  test("one app may have a usage for each method, each with its own evidence", () => {
    const e = endpoint([live]);
    e.usage.push({ app: "alpha", method: "POST", state: "called", evidence: [live] });
    expect(checkEvidence(ds(e), repoDir, [{ slug: "alpha", repo: "o/alpha", commit: "a".repeat(40) }]).filter((p) => !p.message.includes("commit"))).toEqual([]);
  });

  test("a code state with no evidence", () => {
    expect(withState("unchecked", [])).toEqual([expect.stringContaining("evidence is empty")]);
    expect(withState("defined-only", [])).toEqual([expect.stringContaining("evidence is empty")]);
    expect(withState("docs-only", [])).toEqual([]);
  });
  test("defined-only is accepted on live code and on commented code", () => {
    expect(withState("defined-only", [dead])).toEqual([]);
    expect(withState("defined-only", [dead, live])).toEqual([]);
    expect(withState("defined-only", [live])).toEqual([]);
  });
  test("a call line next to a line with the address is accepted", () => {
    put("alpha/call.js", "fetchGrades();\n");
    expect(withState("called", [live, { file: "call.js", line: 1 }])).toEqual([]);
  });
  test("a usage whose only line is a call line is an error", () => {
    expect(withState("called", [{ file: "call.js", line: 1 }])).toEqual([expect.stringContaining("does not hold this endpoint")]);
  });
  test("a call line that does not exist is still an error", () => {
    expect(withState("called", [live, { file: "call.js", line: 9 }])).toEqual([expect.stringContaining("past the end")]);
  });
  test("unchecked or called with every line commented out", () => {
    expect(withState("unchecked", [dead])).toEqual([expect.stringContaining("commented out")]);
    expect(withState("called", [dead])).toEqual([expect.stringContaining("commented out")]);
    expect(withState("unchecked", [dead, live])).toEqual([]);
  });
});

describe("checkAccounted", () => {
  const e = (path: string): Endpoint => ({ ...endpoint([]), id: `mobile/${path.slice(1)}`, path });
  const accounted = (keys: string[], endpoints: Endpoint[], leftOut: string[], corrections: { from: string; to: string[] }[]) =>
    checkAccounted(
      { ...ds(endpoint([])), endpoints, leftOut: leftOut.map((path) => ({ path, reason: "x" })) },
      keys, corrections.map((c) => ({ ...c, reason: "x" })),
    ).map((p) => p.message);

  test("a key must be an endpoint, left out or corrected", () => {
    const keys = ["host/a", "host/b", "host/c", "host/d"];
    expect(accounted(keys, [{ ...e("/a"), host: "host" }], ["host/b"], [{ from: "host/c", to: ["mobile/a"] }]))
      .toEqual([expect.stringContaining("host/d")]);
  });
  test("a correction must point at endpoints and must not be one itself", () => {
    expect(accounted(["host/a"], [{ ...e("/a"), host: "host" }], [], [{ from: "host/a", to: ["mobile/nowhere"] }]))
      .toEqual([expect.stringContaining("mobile/nowhere"), expect.stringContaining("still an endpoint")]);
  });
});

describe("hand-added entries", () => {
  put("gamma/api.js", "const root = 'x';\ncall(root, 'Hazifeladatok', id);\n");
  const pins = [{ slug: "gamma", repo: "o/gamma", commit: "a".repeat(40) }];
  const added = (over: Record<string, unknown> = {}) => ({
    app: "gamma", group: "mobile" as const, host: "school", path: "/ellenorzo/v3/Sajat/Hazifeladatok", method: "GET" as const,
    file: "api.js", line: 2, ...over,
  });
  const dataset = (state: "unchecked" | "defined-only" = "unchecked"): Dataset => ({
    endpoints: [endpoint([], {
      path: "/ellenorzo/v3/Sajat/Hazifeladatok",
      usage: [{ app: "gamma", method: "GET", state, evidence: [{ file: "api.js", line: 2 }] }],
    })],
    apps: [], sources: [], fields: [], leftOut: [], excluded: [], manualFiles: [],
  });
  const run = (manual: Manual, d = dataset()) =>
    checkEvidence(d, repoDir, pins, manual).map((p) => p.message).filter((m) => !m.includes("commit"));

  test("a line the extractor cannot read is fine when the entry holds", () =>
    expect(run({ add: [added()], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] })).toEqual([]));

  test("without the entry the same line is not evidence", () =>
    expect(run({ add: [], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] })).toEqual([expect.stringContaining("does not hold this endpoint")]));

  test("an entry whose line does not hold the path is reported", () =>
    expect(run({ add: [added({ path: "/ellenorzo/v3/Sajat/Hazifeladatok", line: 1 })], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] })).toEqual([expect.stringContaining("does not hold this endpoint")]));

  test("a defined-only state is fine with a commented entry and with a live one", () => {
    expect(run({ add: [added({ commented: true })], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] }, dataset("defined-only"))).toEqual([]);
    expect(run({ add: [added()], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] }, dataset("defined-only"))).toEqual([]);
  });

  test("a word that only an app file named like a test holds counts as used by the app", () => {
    put("delta/api.js", "const root = 'ellenorzo/v3/sajat';\ncall(root, kind);\n");
    put("delta/tests_app.js", "kind = 'Hazifeladatok';\n");
    const d = dataset();
    d.endpoints[0]!.usage[0]!.app = "delta";
    const entry = added({ app: "delta", baseFile: "api.js", baseLine: 1 });
    const check = (appFiles: Manual["appFiles"]) =>
      checkEvidence(d, repoDir, [{ ...pins[0]!, slug: "delta" }], { add: [entry], ignore: [], ignoreFiles: [], docFiles: [], appFiles })
        .map((p) => p.message).filter((m) => !m.includes("commit"));
    expect(check([])).toEqual([expect.stringContaining('never uses the word "hazifeladatok"')]);
    expect(check([{ app: "delta", file: "tests_app.js", reason: "the app itself" }])).toEqual([]);
  });

  test("checkManual: an app file that is gone is reported", () => {
    const manual: Manual = { add: [], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [{ app: "gamma", file: "tests_gone.py", reason: "r" }] };
    expect(checkManual(dataset(), manual, repoDir).map((p) => p.message)).toEqual([expect.stringContaining("tests_gone.py: the file does not exist")]);
  });

  test("checkManual: the line may be evidence of any usage of the app, one per method", () => {
    const d = dataset();
    d.endpoints[0]!.usage = [
      { app: "gamma", method: "GET", state: "called", evidence: [{ file: "api.js", line: 1 }] },
      { app: "gamma", method: "POST", state: "called", evidence: [{ file: "api.js", line: 2 }] },
    ];
    expect(checkManual(d, { add: [added()], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] }, repoDir)).toEqual([]);
  });

  test("checkManual: an entry with no endpoint or no evidence, and an ignored line that is gone", () => {
    const d = dataset();
    const manual: Manual = {
      add: [added(), added({ line: 1 }), added({ path: "/ellenorzo/v3/Sajat/Other" })],
      ignore: [{ app: "gamma", file: "api.js", line: 1, reason: "r" }, { app: "gamma", file: "api.js", line: 9, reason: "r" }],
      ignoreFiles: [], docFiles: [], appFiles: [],
    };
    const messages = checkManual(d, manual, repoDir).map((p) => p.message);
    expect(messages).toHaveLength(3);
    expect(messages[0]).toContain("the line is not evidence");
    expect(messages[1]).toContain("there is no such endpoint");
    expect(messages[2]).toContain("does not exist");
  });
});

describe("checkApps", () => {
  const entry = { slug: "alpha", repo: "o/alpha", url: "https://github.com/o/alpha", commit: "a".repeat(40) };
  const app = { slug: "alpha", repo: "o/alpha", url: "https://github.com/o/alpha", commit: "a".repeat(40) };
  const run = (apps: object[], repos = [entry]) => checkApps({ ...ds(endpoint([])), apps: apps as never }, repos).map((p) => p.message);

  test("an app that matches the repository list is fine", () => expect(run([app])).toEqual([]));

  test("a differing repo, url or commit is reported by name", () => {
    expect(run([{ ...app, repo: "o/other" }])).toEqual([expect.stringContaining("repo")]);
    expect(run([{ ...app, url: "https://github.com/o/other" }])).toEqual([expect.stringContaining("url")]);
    expect(run([{ ...app, commit: "b".repeat(40) }])).toEqual([expect.stringContaining("commit")]);
  });

  test("an app that is not in the repository list is reported", () =>
    expect(run([{ ...app, slug: "ghost" }])).toEqual([expect.stringContaining("ghost")]));

  test("a repository with no app file is fine", () => expect(run([])).toEqual([]));
});

describe("excluded files", () => {
  const excluded = [{ app: "alpha", file: "skipped/data.js", reason: "r" }];
  test("an excluded file is never opened: a folder at its path does not throw", () => {
    mkdirSync(join(repoDir, "alpha", "skipped", "data.js"), { recursive: true });
    const d = { ...ds(endpoint([{ file: "skipped/data.js", line: 1 }])), excluded: [{ ...excluded[0]!, file: "Skipped/data.js" }] };
    expect(() => checkEvidence(d, repoDir, [{ slug: "alpha", repo: "o/alpha", commit: "a".repeat(40) }])).not.toThrow();
  });
  test("an excluded file that is not in the checkout is reported, by app and index", () => {
    const d = { ...ds(endpoint([])), excluded: [...excluded, { app: "alpha", file: "gone.js", reason: "r" }] };
    expect(checkExcludedFiles(d, repoDir).map((p) => p.message)).toEqual(["excluded[1] (alpha): the file does not exist in the checkout"]);
  });
  test("an app that is not checked out is not reported", () => {
    expect(checkExcludedFiles({ ...ds(endpoint([])), excluded: [{ app: "nowhere", file: "a.js", reason: "r" }] }, repoDir)).toEqual([]);
  });
});

describe("checkCodeRefs", () => {
  const data = (): Dataset => ({
    ...ds(endpoint([])),
    apps: [{ slug: "alpha" }, { slug: "ghost" }] as never,
    excluded: [{ app: "alpha", file: "Secret.js", reason: "r" }],
  });
  const messages = (...refs: [string, string, number, string][]) => checkCodeRefs({ a: refs }, data(), repoDir).map((p) => p.message);

  test("a line that holds the text is fine", () =>
    expect(messages(["alpha", "api.js", 2, "Sajat/Ertekelesek"])).toEqual([]));

  test("a line that holds something else, or is not there", () => {
    expect(messages(["alpha", "api.js", 1, "Sajat/Ertekelesek"])).toEqual(['a[0]: alpha api.js:1 does not hold "Sajat/Ertekelesek"']);
    expect(messages(["alpha", "api.js", 99, "x"])).toEqual(['a[0]: alpha api.js:99 does not hold "x"']);
    expect(messages(["alpha", "nope.js", 1, "x"])).toEqual(["a[0]: alpha nope.js: the file does not exist"]);
  });

  test("an empty text would fit every line", () =>
    expect(messages(["alpha", "api.js", 2, " "])).toEqual(["a[0]: alpha api.js:2 has no expected text"]));

  test("an unknown app, and one that is not checked out", () => {
    expect(messages(["beta-x", "api.js", 2, "x"])).toEqual(['a[0]: unknown app "beta-x"']);
    expect(messages(["ghost", "api.js", 2, "x"])).toEqual(["a[0]: ghost api.js: the file does not exist"]);
  });

  test("an excluded file is refused without naming it", () =>
    expect(messages(["alpha", "secret.js", 1, "x"])).toEqual(["a[0] (alpha): points to an excluded source"]));
});
