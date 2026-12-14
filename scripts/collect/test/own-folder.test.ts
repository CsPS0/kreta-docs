import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RepoEntry } from "@kreta-docs/schema";
import { isInside, MARKER, realPath } from "../src/own-folder.ts";
import { fetchAll, fetchNewest, fetchRepo } from "../src/repos.ts";

// Only small repositories that this file creates in a temporary folder. Never point a test here at a real one.
const work = mkdtempSync(join(tmpdir(), "collect-own-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], {
    cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
  }).trim();
const newRepo = (dir: string, text: string): string => {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  writeFileSync(join(dir, "a.txt"), text);
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", text);
  return git(dir, "rev-parse", "HEAD");
};

let n = 0;
let base: string;
let remote: string;
let first: string;
let second: string;
beforeEach(() => {
  base = join(work, String(n++));
  remote = join(base, "remote");
  first = newRepo(remote, "one");
  writeFileSync(join(remote, "a.txt"), "two");
  git(remote, "commit", "-q", "-am", "two");
  second = git(remote, "rev-parse", "HEAD");
});
const entry = (commit = second, over: Partial<RepoEntry> = {}): RepoEntry =>
  ({ slug: "pala", repo: "o/pala", url: remote.replaceAll("\\", "/"), commit, ...over });
const goOffline = () => renameSync(remote, `${remote}-gone`);
const REFUSED = /Nem ez az eszköz hozta létre/;

/** Somebody's own work: a commit that is nowhere else, a changed file and a new one, and its own origin. */
function foreignRepo(dir: string) {
  const head = newRepo(dir, "my own commit");
  git(dir, "remote", "add", "origin", "https://example.invalid/mine");
  writeFileSync(join(dir, "a.txt"), "not committed");
  writeFileSync(join(dir, "new.txt"), "not added");
  const all = () => readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => !f.endsWith("index")).sort();
  const files = all();
  return () => {
    expect(all()).toEqual(files);
    expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("not committed");
    expect(readFileSync(join(dir, "new.txt"), "utf8")).toBe("not added");
    expect(git(dir, "rev-parse", "HEAD")).toBe(head);
    expect(git(dir, "config", "--get", "remote.origin.url")).toBe("https://example.invalid/mine");
  };
}

describe("a folder that this tool did not create", () => {
  const ways: [string, (e: RepoEntry, cache: string) => Promise<string>][] = [["fetchRepo", fetchRepo], ["fetchNewest", fetchNewest]];

  test.each(ways)("%s leaves it as it is, with the repository there and gone", async (_name, fetchOne) => {
    const cache = join(base, "projects");
    const untouched = foreignRepo(join(cache, "pala"));
    await expect(fetchOne(entry(), cache)).rejects.toThrow(REFUSED);
    untouched();
    goOffline();
    await expect(fetchOne(entry(), cache)).rejects.toThrow(REFUSED);
    untouched();
    expect(readdirSync(cache)).toEqual(["pala"]);
  });

  test.each(ways)("a whole run with %s reports it and goes on with the rest", async (_name, fetchOne) => {
    const cache = join(base, "projects");
    const untouched = foreignRepo(join(cache, "pala"));
    const result = await fetchAll([entry(), entry(second, { slug: "other" })], cache, { minFreeBytes: 1, freeBytes: () => 10, fetchOne });
    expect(result.fetched).toEqual(["other"]);
    expect(result.failed).toEqual([{ slug: "pala", reason: expect.stringMatching(REFUSED) }]);
    untouched();
  });

  test("not even one that is at the wanted commit of the wanted repository", async () => {
    const cache = join(base, "projects");
    git(base, "clone", "-q", remote, join(cache, "pala"));
    await expect(fetchRepo(entry(), cache)).rejects.toThrow(REFUSED);
    expect(existsSync(join(cache, "pala", ".git", MARKER))).toBe(false);
  });

  test("a folder without git, a file, and a .git that only points elsewhere", async () => {
    const cache = join(base, "projects");
    mkdirSync(join(cache, "plain"), { recursive: true });
    writeFileSync(join(cache, "plain", "thesis.txt"), "x");
    writeFileSync(join(cache, "file"), "x");
    git(remote, "worktree", "add", "-q", "--detach", join(cache, "tree"));
    for (const slug of ["plain", "file", "tree"]) await expect(fetchRepo(entry(first, { slug }), cache)).rejects.toThrow(REFUSED);
    expect(readFileSync(join(cache, "plain", "thesis.txt"), "utf8")).toBe("x");
    expect(readFileSync(join(cache, "tree", "a.txt"), "utf8")).toBe("two");
  });

  test.each(["--cache", "--newest", "KRETA_DOCS_CACHE"])("the command line refuses it in Hungarian: %s", (way) => {
    const untouched = foreignRepo(join(base, "repos", "pala"));
    const data = join(base, "data");
    mkdirSync(data);
    writeFileSync(join(data, "repos.yaml"), `- {slug: pala, repo: o/pala, url: "https://example.invalid/pala", commit: "${first}"}\n`);
    const elsewhere = join(base, "elsewhere");
    const args = way === "--cache" ? ["fetch", "--cache", join(base, "repos")]
      : way === "--newest" ? ["report", "--cache", elsewhere, "--newest", join(base, "repos")]
      : ["fetch"];
    const p = Bun.spawnSync(["bun", "run", join(import.meta.dir, "../src/import.ts"), ...args, "--data", data, "--only", "pala"], {
      env: { ...process.env, KRETA_DOCS_CACHE: way === "KRETA_DOCS_CACHE" ? base : elsewhere },
    });
    expect(p.exitCode).toBe(1);
    expect(p.stdout.toString() + p.stderr.toString()).toMatch(REFUSED);
    untouched();
  });

  test("a link in place of the folder, even to a checkout of our own", async () => {
    const dir = await fetchRepo(entry(first), join(base, "cache"));
    mkdirSync(join(base, "other"));
    symlinkSync(dir, join(base, "other", "pala"), "junction");
    await expect(fetchRepo(entry(second), join(base, "other"))).rejects.toThrow(REFUSED);
    expect(git(dir, "rev-parse", "HEAD")).toBe(first);
  });
});

describe("a folder of our own", () => {
  test("has a marker, and the checkout stays clean", async () => {
    for (const fetchOne of [fetchRepo, fetchNewest]) {
      const dir = await fetchOne(entry(), join(base, fetchOne.name));
      expect(existsSync(join(dir, ".git", MARKER))).toBe(true);
      expect(git(dir, "status", "--porcelain", "--ignored")).toBe("");
      expect(readdirSync(join(base, fetchOne.name))).toEqual(["pala"]);
    }
  });

  test("a good checkout survives a network failure and a commit that does not exist", async () => {
    const cache = join(base, "cache");
    const dir = await fetchRepo(entry(first), cache);
    const run = (e: RepoEntry, fetchOne = fetchRepo) => fetchAll([e], cache, { minFreeBytes: 1, freeBytes: () => 10, fetchOne });
    const good = () => {
      expect(git(dir, "rev-parse", "HEAD")).toBe(first);
      expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("one");
    };
    expect((await run(entry("b".repeat(40)))).failed).toHaveLength(1);
    good();
    goOffline();
    expect((await run(entry(second))).failed).toHaveLength(1);
    good();
    expect((await run(entry(second), fetchNewest)).failed).toHaveLength(1);
    good();
    renameSync(`${remote}-gone`, remote);
    expect((await run(entry(second))).fetched).toEqual(["pala"]);
    expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("two");
  });

  test("what a failed first download made is removed; an empty folder that was there stays", async () => {
    const cache = join(base, "cache");
    mkdirSync(join(cache, "empty"), { recursive: true });
    goOffline();
    for (const slug of ["pala", "empty"]) await expect(fetchRepo(entry(second, { slug }), cache)).rejects.toThrow();
    expect(readdirSync(cache)).toEqual(["empty"]);
    expect(readdirSync(join(cache, "empty"))).toEqual([]);
  });

  test("a download that was cut off right after the marker goes on, and never works on the repository around it", async () => {
    const outer = join(base, "outer");
    const untouched = foreignRepo(outer);
    // the cache lies inside another repository, as .cache does
    const dir = join(outer, "cache", "pala");
    mkdirSync(join(dir, ".git"), { recursive: true });
    writeFileSync(join(dir, ".git", MARKER), "");
    await fetchRepo(entry(second), join(outer, "cache"));
    expect(git(dir, "rev-parse", "HEAD")).toBe(second);
    rmSync(join(outer, "cache"), { recursive: true });
    untouched();
  });

  test("holds the files as they are in the repository, whatever git is set to do with line ends", async () => {
    writeFileSync(join(remote, "a.txt"), "one\ntwo\n");
    git(remote, "commit", "-q", "-am", "lines");
    const set = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.autocrlf", GIT_CONFIG_VALUE_0: "true" };
    Object.assign(process.env, set);
    try {
      const dir = await fetchRepo(entry(git(remote, "rev-parse", "HEAD")), join(base, "cache"));
      expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("one\ntwo\n");
    } finally {
      for (const name of Object.keys(set)) delete process.env[name];
    }
  });

  test("git variables of the calling program do not lead to another repository", async () => {
    const mine = join(base, "mine");
    const untouched = foreignRepo(mine);
    const set = { GIT_DIR: join(mine, ".git"), GIT_WORK_TREE: mine, GIT_INDEX_FILE: join(mine, ".git", "index") };
    Object.assign(process.env, set);
    try {
      await fetchRepo(entry(second), join(base, "cache"));
    } finally {
      for (const name of Object.keys(set)) delete process.env[name];
    }
    untouched();
    expect(git(join(base, "cache", "pala"), "rev-parse", "HEAD")).toBe(second);
  });
});

describe("a checkout from before the marker", () => {
  /** A repository root with .cache/repos/pala, downloaded by an older version of this tool. */
  const before = (root: string, origin = entry().url) => {
    const dir = join(root, ".cache", "repos", "pala");
    mkdirSync(dir, { recursive: true });
    git(dir, "init", "-q");
    git(dir, "remote", "add", "origin", origin);
    git(dir, "fetch", "-q", remote, first);
    git(dir, "checkout", "-q", "--detach", first);
    return dir;
  };

  test("is taken over in the repository's own cache folder, and gets the marker", async () => {
    for (const commit of [first, second]) { // already there, or moved on
      const root = join(base, `root-${commit}`);
      const dir = before(root);
      await fetchRepo(entry(commit), join(root, ".cache", "repos"), { root });
      expect(git(dir, "rev-parse", "HEAD")).toBe(commit);
      expect(existsSync(join(dir, ".git", MARKER))).toBe(true);
    }
  });

  test("is taken over through a link to the repository too", async () => {
    const root = join(base, "root");
    const dir = before(root);
    symlinkSync(root, join(base, "link"), "junction");
    await fetchRepo(entry(second), join(base, "link", ".cache", "repos"), { root });
    expect(git(dir, "rev-parse", "HEAD")).toBe(second);
  });

  test("is refused with another origin", async () => {
    const root = join(base, "root");
    const dir = before(root, "https://example.invalid/mine");
    await expect(fetchRepo(entry(second), join(root, ".cache", "repos"), { root })).rejects.toThrow(REFUSED);
    expect(git(dir, "rev-parse", "HEAD")).toBe(first);
    expect(existsSync(join(dir, ".git", MARKER))).toBe(false);
  });

  test("is refused in any other folder, also one that the cache folder only links to", async () => {
    const projects = join(base, "projects");
    const dir = before(join(base, "elsewhere"));
    mkdirSync(projects);
    renameSync(dir, join(projects, "pala"));
    const root = join(base, "root");
    mkdirSync(join(root, ".cache"), { recursive: true });
    symlinkSync(projects, join(root, ".cache", "repos"), "junction");
    for (const cache of [projects, join(root, ".cache", "repos")])
      await expect(fetchRepo(entry(second), cache, { root })).rejects.toThrow(REFUSED);
    expect(git(join(projects, "pala"), "rev-parse", "HEAD")).toBe(first);
  });

  test("is never taken over as the newest code", async () => {
    const root = join(base, "root");
    before(root);
    await expect(fetchNewest(entry(), join(root, ".cache", "repos"))).rejects.toThrow(REFUSED);
  });
});

describe("isInside", () => {
  test("knows a folder by every name it has", () => {
    const real = join(base, "Cache Folder", "repos");
    mkdirSync(real, { recursive: true });
    symlinkSync(join(base, "Cache Folder"), join(base, "link"), "junction");
    const names = [real, join(real, "pala", "x"), real.toUpperCase(), join(base, "link", "repos"), join(base, "link", "repos", "not-there")];
    if (process.platform === "win32") names.push(`\\\\?\\${real}`, `\\\\?\\${real}\\pala`, real.replaceAll("\\", "/"));
    for (const name of names) {
      expect({ name, inside: isInside(name, real) }).toEqual({ name, inside: true });
      if (!name.includes("pala") && !name.includes("not-there")) expect({ name, inside: isInside(real, name) }).toEqual({ name, inside: true });
    }
    for (const name of [base, join(base, "Cache Folder"), join(base, "Cache Folder", "repos2"), join(base, "Cache Folder", "..repos")])
      expect({ name, inside: isInside(name, real) }).toEqual({ name, inside: false });
  });

  test.skipIf(process.platform !== "win32")("a short 8.3 name is the same folder", () => {
    const short = `${process.env.SystemDrive}\\PROGRA~1`; // only read
    if (existsSync(short)) expect(realPath(short)).toBe(realPath(process.env.ProgramFiles!));
  });
});

test("a server that never answers does not hold the run up for ever", async () => {
  const server = createServer(() => {});
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as { port: number };
  try {
    const cache = join(base, "cache");
    await expect(fetchRepo(entry(second, { url: `https://127.0.0.1:${port}/x` }), cache, { timeoutMs: 1500 })).rejects.toThrow(/Időtúllépés/);
    expect(readdirSync(cache)).toEqual([]);
  } finally {
    server.close();
  }
}, 20_000);

test.each(["index.lock", "shallow.lock"])("a %s left by a run that was cut off is named, with what to do", async (lock) => {
  const cache = join(base, "cache");
  const dir = await fetchRepo(entry(first), cache);
  writeFileSync(join(dir, ".git", lock), "");
  await expect(fetchRepo(entry(second), cache)).rejects.toThrow(/zárolása maradt itt.*töröld ezt a mappát/);
  expect(git(dir, "rev-parse", "HEAD")).toBe(first);
});

test("a commit that the repository does not have is named, with git's own reason", async () => {
  await expect(fetchRepo(entry("1".repeat(40)), join(base, "cache"))).rejects.toThrow(/commit 1{40} not found in .+ \((fatal|error): /);
});
