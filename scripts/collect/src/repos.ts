import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statfsSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { DataError } from "@kreta-docs/schema";
import { parse } from "yaml";
import { z } from "zod";

const run = promisify(execFile);

/** The least free disk space with which repositories are still downloaded. */
export const MIN_FREE_BYTES = 2e9;

export const RepoEntrySchema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase letters, digits and single dashes"),
  repo: z.string().regex(/^[^/\s]+\/[^/\s]+$/, "owner/name"),
  url: z.string().min(1),
  commit: z.string().regex(/^[0-9a-f]{40}$/, "a full 40 character commit hash"),
  source: z.string().optional(),
});
export type RepoEntry = z.infer<typeof RepoEntrySchema>;

/** Reads and checks data/repos.yaml. */
export function loadRepos(dataDir: string): RepoEntry[] {
  const rel = "repos.yaml";
  let raw: unknown;
  try {
    raw = parse(readFileSync(join(dataDir, rel), "utf8"));
  } catch (e) {
    throw new DataError([`${rel}: (file): ${(e as Error).message.split("\n")[0]}`]);
  }
  const result = z.array(RepoEntrySchema).safeParse(raw);
  if (!result.success) {
    throw new DataError(result.error.issues.map((i) => `${rel}: ${i.path.join(".") || "(file)"}: ${i.message}`));
  }
  const seen = new Set<string>();
  const problems: string[] = [];
  result.data.forEach((entry, index) => {
    if (seen.has(entry.slug)) problems.push(`${rel}: ${index}.slug: "${entry.slug}" is used twice`);
    seen.add(entry.slug);
  });
  if (problems.length > 0) throw new DataError(problems);
  return result.data;
}

const GIT_ENV = {
  GIT_TERMINAL_PROMPT: "0",
  GIT_LFS_SKIP_SMUDGE: "1",
  GIT_ALLOW_PROTOCOL: "file:https",
};

/** True when git's message says the server refuses to send a commit by its hash. */
export const isRefusedCommit = (message: string): boolean =>
  /not our ref|unadvertised object|couldn't find remote ref|did not match any|no such remote ref|allowReachableSHA1InWant/i
    .test(message);

/** A git runner for cacheDir/<slug> with hooks, LFS, symlinks and submodules switched off; creates the folder. */
export function gitIn(cacheDir: string, slug: string, timeout?: number) {
  const noHooks = resolve(cacheDir, ".no-hooks");
  mkdirSync(noHooks, { recursive: true });
  const dir = resolve(cacheDir, slug);
  mkdirSync(dir, { recursive: true });
  const git = async (...args: string[]) =>
    (
      await run(
        "git",
        [
          "-c", `core.hooksPath=${noHooks}`, "-c", "core.symlinks=false", "-c", "core.longpaths=true",
          "-c", "core.fsmonitor=false", "-c", "submodule.recurse=false",
          "-c", "filter.lfs.smudge=", "-c", "filter.lfs.process=", "-c", "filter.lfs.required=false",
          ...args,
        ],
        { cwd: dir, env: { ...process.env, ...GIT_ENV }, maxBuffer: 64 * 1024 * 1024, timeout },
      )
    ).stdout.trim();
  return { dir, git };
}

/**
 * Makes sure cacheDir/<slug> holds entry.commit and returns that folder.
 * Nothing in the repository is run: no hooks, no LFS downloads, no symlinks, no submodules.
 */
export async function fetchRepo(entry: RepoEntry, cacheDir: string): Promise<string> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.slug)) throw new Error(`unsafe slug: ${entry.slug}`);
  if (!/^[0-9a-f]{40}$/.test(entry.commit)) throw new Error(`commit must be a full hash: ${entry.commit}`);
  if (entry.url === "" || entry.url.startsWith("-")) throw new Error(`unsafe url: ${entry.url}`);

  const { dir, git } = gitIn(cacheDir, entry.slug);

  if (existsSync(join(dir, ".git"))) {
    const head = await git("rev-parse", "HEAD").catch(() => "");
    if (head === entry.commit) return dir;
  } else {
    await git("init", "-q", "--template=");
  }
  await git("remote", "set-url", "origin", entry.url).catch(() => git("remote", "add", "origin", entry.url));

  const fetch = ["fetch", "--no-tags", "--no-recurse-submodules"];
  try {
    await git(...fetch, "--depth", "1", "origin", entry.commit);
  } catch (e) {
    const message = `${(e as Error).message}\n${(e as { stderr?: string }).stderr ?? ""}`;
    if (!isRefusedCommit(message)) throw e;
    await git(...fetch, "origin"); // the server refused the hash: take the full history
  }
  try {
    await git("checkout", "-q", "--force", "--detach", entry.commit);
  } catch {
    throw new Error(`commit ${entry.commit} not found in ${entry.url}`);
  }
  return dir;
}

const FETCH_TIMEOUT_MS = 5 * 60 * 1000;

/** Makes sure cacheDir/<slug> holds the newest commit of the default branch (shallow) and returns that folder. */
export async function fetchNewest(entry: RepoEntry, cacheDir: string): Promise<string> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.slug)) throw new Error(`unsafe slug: ${entry.slug}`);
  if (entry.url === "" || entry.url.startsWith("-")) throw new Error(`unsafe url: ${entry.url}`);
  const { dir, git } = gitIn(cacheDir, entry.slug, FETCH_TIMEOUT_MS);
  if (!existsSync(join(dir, ".git"))) await git("init", "-q", "--template=");
  await git("remote", "set-url", "origin", entry.url).catch(() => git("remote", "add", "origin", entry.url));
  await git("fetch", "--no-tags", "--no-recurse-submodules", "--depth", "1", "origin", "HEAD");
  await git("checkout", "-q", "--force", "--detach", "FETCH_HEAD");
  return dir;
}

export type FetchAllOptions = {
  minFreeBytes: number;
  fetchOne?: (entry: RepoEntry, cacheDir: string) => Promise<string>;
  freeBytes?: (dir: string) => number;
  log?: (line: string) => void;
};
export type FetchAllResult = { fetched: string[]; failed: { slug: string; reason: string }[]; notStarted: string[] };

export const freeBytesOf = (dir: string): number => {
  mkdirSync(dir, { recursive: true });
  const s = statfsSync(dir);
  return s.bavail * s.bsize;
};

/**
 * Fetches the repositories one at a time. A gone repository does not stop the rest,
 * but a disk with too little free space does: the repositories after it are not started.
 */
export async function fetchAll(entries: RepoEntry[], cacheDir: string, options: FetchAllOptions): Promise<FetchAllResult> {
  const fetchOne = options.fetchOne ?? fetchRepo;
  const freeBytes = options.freeBytes ?? freeBytesOf;
  const log = options.log ?? (() => {});
  const result: FetchAllResult = { fetched: [], failed: [], notStarted: [] };
  for (const [i, entry] of entries.entries()) {
    const free = freeBytes(cacheDir);
    if (free < options.minFreeBytes) {
      log(`Kevés a szabad hely (${(free / 1e9).toFixed(1)} GB): a letöltés megáll.`);
      result.notStarted = entries.slice(i).map((e) => e.slug);
      break;
    }
    log(`[${i + 1}/${entries.length}] ${entry.slug} ...`);
    try {
      await fetchOne(entry, cacheDir);
      result.fetched.push(entry.slug);
    } catch (e) {
      rmSync(resolve(cacheDir, entry.slug), { recursive: true, force: true });
      result.failed.push({ slug: entry.slug, reason: (e as Error).message.split("\n")[0]! });
      log(`  nem sikerült: ${entry.slug}`);
    }
  }
  return result;
}
