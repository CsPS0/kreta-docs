import { afterAll, beforeAll, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRepos, type RepoEntry } from "@kreta-docs/schema";
import { fetchAll, fetchRepo, isRefusedCommit } from "../src/repos.ts";

const work = mkdtempSync(join(tmpdir(), "collect-repos-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const commit = "a".repeat(40);
const entry = (over: Record<string, unknown> = {}) => ({
  slug: "pala", repo: "CsPS0/pala", url: "https://github.com/CsPS0/pala", commit, ...over,
});
const dataDirWith = (name: string, yaml: string) => {
  const dir = join(work, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "repos.yaml"), yaml);
  return dir;
};
const quoted = (e: Record<string, unknown>) =>
  `- ${Object.entries(e).map(([k, v]) => `${k}: "${v}"`).join("\n  ")}\n`;

test("loadRepos reads the entries", () => {
  const dir = dataDirWith("ok", quoted(entry()) + quoted(entry({ slug: "docs", source: "some-docs" })));
  expect(loadRepos(dir)).toEqual([entry(), entry({ slug: "docs", source: "some-docs" })]);
});

test("loadRepos keeps an all-digit commit as text", () => {
  const digits = "1".repeat(40);
  expect(loadRepos(dataDirWith("digits", `- slug: a\n  repo: o/a\n  url: https://x.invalid/a\n  commit: "${digits}"\n`))[0]?.commit).toBe(digits);
});

test("loadRepos rejects a repeated slug, an unknown key and a bad commit", () => {
  expect(() => loadRepos(dataDirWith("dup", quoted(entry()) + quoted(entry({ repo: "o/other" }))))).toThrow(/slug/);
  expect(() => loadRepos(dataDirWith("key", quoted(entry({ extra: "x" }))))).toThrow(/extra/);
  expect(() => loadRepos(dataDirWith("sha", quoted(entry({ commit: "9ba2852" }))))).toThrow(/commit/);
});

test("loadRepos fails when the file is missing", () => {
  expect(() => loadRepos(join(work, "nothing-here"))).toThrow(/repos\.yaml/);
});

test("data/repos.yaml lists the 64 repositories", () => {
  const repos = loadRepos(join(import.meta.dir, "../../../data"));
  expect(repos.length).toBe(64);
  const by = new Map(repos.map((r) => [r.slug, r]));
  expect(by.get("pala")?.commit).toMatch(/^9ba2852/);
  expect(by.get("rsfilc")?.url).toBe("https://codeberg.org/jark/rsfilc");
  expect(by.get("ekreta-rs")?.url).toBe("https://codeberg.org/jark/ekreta-rs");
  expect(by.has("bru02-kreten") && by.has("micr0softstore-kreten")).toBe(true);
  expect(repos.filter((r) => r.source).map((r) => r.source).sort()).toEqual([
    "e-kreta-api-docs", "ekreta-api-2023", "ekreta-api-docs-2022", "ekreta-docs-v3", "webapi-documentation",
  ]);
  for (const r of repos) {
    const name = r.repo.split("/")[1]!.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    expect(r.slug === name || r.slug === `${r.repo.split("/")[0]!.toLowerCase()}-${name}`).toBe(true);
  }
});

// fetchRepo, against a local repository instead of the network
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], {
    cwd, encoding: "utf8",
  }).trim();

let remote: string;
let first: string;
let second: string;
beforeAll(() => {
  remote = join(work, "remote");
  mkdirSync(remote);
  git(remote, "init", "-q");
  writeFileSync(join(remote, "a.txt"), "one");
  git(remote, "add", "a.txt");
  git(remote, "commit", "-q", "-m", "one");
  first = git(remote, "rev-parse", "HEAD");
  writeFileSync(join(remote, "a.txt"), "two");
  const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: remote, input: "a.txt", encoding: "utf8" }).trim();
  git(remote, "update-index", "--add", "--cacheinfo", `120000,${blob},link`);
  git(remote, "add", "a.txt");
  git(remote, "commit", "-q", "-m", "two");
  second = git(remote, "rev-parse", "HEAD");
});

const repoEntry = (commitId: string, slug = "local"): RepoEntry => ({
  slug, repo: "o/local", url: remote.replaceAll("\\", "/"), commit: commitId,
});

test("fetchRepo checks out the tip commit", async () => {
  const cache = join(work, "cache-tip");
  const dir = await fetchRepo(repoEntry(second), cache);
  expect(git(dir, "rev-parse", "HEAD")).toBe(second);
  expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("two");
});

test("fetchRepo checks out an older commit", async () => {
  const dir = await fetchRepo(repoEntry(first), join(work, "cache-old"));
  expect(git(dir, "rev-parse", "HEAD")).toBe(first);
  expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("one");
});

test("fetchRepo writes a symlink as a plain file", async () => {
  const dir = await fetchRepo(repoEntry(second), join(work, "cache-link"));
  expect(readFileSync(join(dir, "link"), "utf8")).toBe("a.txt");
});

test("fetchRepo returns at once when the folder is at the commit", async () => {
  const cache = join(work, "cache-again");
  const dir = await fetchRepo(repoEntry(second), cache);
  const gone = `${remote}-moved`;
  renameSync(remote, gone);
  try {
    expect(await fetchRepo(repoEntry(second), cache)).toBe(dir);
  } finally {
    renameSync(gone, remote);
  }
});

test("fetchRepo moves a folder to another commit", async () => {
  const cache = join(work, "cache-move");
  await fetchRepo(repoEntry(first), cache);
  const dir = await fetchRepo(repoEntry(second), cache);
  expect(git(dir, "rev-parse", "HEAD")).toBe(second);
});

test("fetchRepo does not run hooks", async () => {
  const cache = join(work, "cache-hooks");
  const dir = await fetchRepo(repoEntry(first), cache);
  const ran = join(work, "hook-ran");
  const hook = join(dir, ".git", "hooks", "post-checkout");
  mkdirSync(join(dir, ".git", "hooks"), { recursive: true });
  writeFileSync(hook, `#!/bin/sh\necho ran > "${ran.replaceAll("\\", "/")}"\n`, { mode: 0o755 });
  await fetchRepo(repoEntry(second), cache);
  expect(existsSync(ran)).toBe(false);
  // the hook itself works; symlinks stay off as fetchRepo had them, or Linux sees the plain "link" file as changed
  git(dir, "-c", "core.symlinks=false", "checkout", "-q", "--detach", first);
  expect(existsSync(ran)).toBe(true);
});

test("fetchRepo fails for a commit the server does not have", async () => {
  await expect(fetchRepo(repoEntry("b".repeat(40)), join(work, "cache-bad"))).rejects.toThrow(/commit/);
});

test("fetchRepo refuses an unsafe entry", async () => {
  await expect(fetchRepo({ ...repoEntry(second), slug: "../x" }, join(work, "cache-x"))).rejects.toThrow(/slug/);
  await expect(fetchRepo({ ...repoEntry(second), url: "--upload-pack=x" }, join(work, "cache-y"))).rejects.toThrow(/url/);
});

test("only a refused commit leads to the full history", () => {
  expect(isRefusedCommit("fatal: remote error: upload-pack: not our ref abc")).toBe(true);
  expect(isRefusedCommit("error: Server does not allow request for unadvertised object abc")).toBe(true);
  expect(isRefusedCommit("fatal: unable to access 'https://x/': Could not resolve host: x")).toBe(false);
  expect(isRefusedCommit("fatal: unable to access 'https://x/': Failed to connect")).toBe(false);
});

test("fetchAll goes on after a failed repository and lists it", async () => {
  const entries = ["a", "b", "c"].map((slug) => repoEntry(second, slug));
  const cache = join(work, "cache-all");
  const result = await fetchAll(entries, cache, {
    minFreeBytes: 1,
    freeBytes: () => 10,
    fetchOne: async (e) => {
      if (e.slug === "b") throw new Error("gone\nmore");
      return join(cache, e.slug);
    },
  });
  expect(result).toEqual({ fetched: ["a", "c"], failed: [{ slug: "b", reason: "gone" }], notStarted: [] });
});

test("fetchAll stops before a repository when the disk is nearly full", async () => {
  const entries = ["a", "b", "c"].map((slug) => repoEntry(second, slug));
  const free = [100, 100, 5];
  const started: string[] = [];
  const result = await fetchAll(entries, join(work, "cache-full"), {
    minFreeBytes: 50,
    freeBytes: () => free.shift()!,
    fetchOne: async (e) => (started.push(e.slug), ""),
  });
  expect(started).toEqual(["a", "b"]);
  expect(result.notStarted).toEqual(["c"]);
});
