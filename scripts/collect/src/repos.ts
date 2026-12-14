import { execFile, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, statfsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { RepoEntry } from "@kreta-docs/schema";
import { claimFolder, type OldCache } from "./own-folder.ts";

const run = promisify(execFile);

/** The least free disk space with which repositories are still downloaded. */
export const MIN_FREE_BYTES = 2e9;

/** Variables that would lead git to another repository than the folder it runs in. */
const REPOSITORY_VARS = [
  "GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE",
];

const gitEnv = (): NodeJS.ProcessEnv => {
  // LC_ALL: the messages read below stay English on every machine
  const env: NodeJS.ProcessEnv = { ...process.env, LC_ALL: "C", GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1", GIT_ALLOW_PROTOCOL: "file:https" };
  for (const name of REPOSITORY_VARS) delete env[name];
  return env;
};

/** True when git's message says the server refuses to send a commit by its hash. */
export const isRefusedCommit = (message: string): boolean =>
  /not our ref|unadvertised object|couldn't find remote ref|did not match any|no such remote ref|allowReachableSHA1InWant/i
    .test(message);

/**
 * Ends git. On Windows its network helper would go on alone and keep the folder busy, so that one is ended too.
 * On Linux the helper lives on for a while with git's output open: without closing our side the wait would not end.
 */
function stop(git: ChildProcess) {
  if (process.platform === "win32") spawnSync("taskkill", ["/F", "/T", "/PID", String(git.pid)], { stdio: "ignore" });
  else git.kill();
  git.stdout?.destroy();
  git.stderr?.destroy();
}

/** A git runner for the repository in `dir`, with hooks, LFS, symlinks and submodules switched off. */
function gitIn(dir: string, timeoutMs: number) {
  const gitDir = join(dir, ".git");
  return async (...args: string[]): Promise<string> => {
    // told where the repository is, git does not look for one in the folders above
    const place = args[0] === "init" ? [] : [`--git-dir=${gitDir}`, `--work-tree=${dir}`];
    const started = run(
      "git",
      [
        ...place,
        "-c", `core.hooksPath=${join(gitDir, "no-hooks")}`, "-c", "core.symlinks=false", "-c", "core.longpaths=true", "-c", "core.autocrlf=false",
        "-c", "core.fsmonitor=false", "-c", "submodule.recurse=false",
        "-c", "filter.lfs.smudge=", "-c", "filter.lfs.process=", "-c", "filter.lfs.required=false",
        ...args,
      ],
      { cwd: dir, env: gitEnv(), maxBuffer: 64 * 1024 * 1024 },
    );
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      stop(started.child);
    }, timeoutMs);
    try {
      return (await started).stdout.trim();
    } catch (e) {
      if (late) throw new Error(`Időtúllépés: a git ${args[0]} ${timeoutMs / 1000} másodperc alatt nem készült el.`);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };
}

type Git = ReturnType<typeof gitIn>;

/** What git itself says about a failure: its last message, or the error's own text. */
const gitReason = (e: unknown): string => {
  const { stderr = "", message } = e as Error & { stderr?: string };
  return stderr.split("\n").findLast((line) => /^(fatal|error):/.test(line)) ?? message;
};

/** True when a run that was cut off left a lock file behind, so that git refuses to work in the folder. */
const isLocked = (e: unknown): boolean => /^(?:fatal|error): Unable to create '.*\.lock': File exists/m.test((e as { stderr?: string }).stderr ?? "");

/** The longest time for one git command. */
const TIMEOUT_MS = 5 * 60 * 1000;
const ROOT = join(import.meta.dir, "..", "..", "..");

/** Does `work` in the repository <cacheDir>/<slug>, whose origin is the entry's address. What a failed first download made is removed. */
async function inCheckout(entry: RepoEntry, cacheDir: string, timeoutMs: number, old: OldCache | undefined, work: (git: Git) => Promise<void>): Promise<string> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.slug)) throw new Error(`unsafe slug: ${entry.slug}`);
  if (entry.url === "" || entry.url.startsWith("-")) throw new Error(`unsafe url: ${entry.url}`);
  const { dir, undo } = claimFolder(cacheDir, entry.slug, old);
  try {
    const git = gitIn(dir, timeoutMs);
    if (!existsSync(join(dir, ".git", "HEAD"))) await git("init", "-q", "--template=");
    await work(git);
    return dir;
  } catch (e) {
    undo();
    if (isLocked(e)) throw new Error(`Egy félbeszakadt futás zárolása maradt itt. Ha más futás nem dolgozik benne, töröld ezt a mappát, és indítsd újra: ${dir}`);
    throw e;
  }
}

const setOrigin = (git: Git, url: string) =>
  git("remote", "set-url", "origin", url).catch(() => git("remote", "add", "origin", url));

/**
 * Makes sure cacheDir/<slug> holds entry.commit and returns that folder. A folder that this tool did not make is refused.
 * Nothing in the repository is run: no hooks, no LFS downloads, no symlinks, no submodules.
 */
export async function fetchRepo(entry: RepoEntry, cacheDir: string, { root = ROOT, timeoutMs = TIMEOUT_MS } = {}): Promise<string> {
  if (!/^[0-9a-f]{40}$/.test(entry.commit)) throw new Error(`commit must be a full hash: ${entry.commit}`);
  return inCheckout(entry, cacheDir, timeoutMs, { root, url: entry.url }, async (git) => {
    if ((await git("rev-parse", "HEAD").catch(() => "")) === entry.commit) return;
    await setOrigin(git, entry.url);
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
    } catch (e) {
      if (isLocked(e)) throw e;
      throw new Error(`commit ${entry.commit} not found in ${entry.url} (${gitReason(e)})`);
    }
  });
}

/** Makes sure cacheDir/<slug> holds the newest commit of the default branch (shallow) and returns that folder. */
export const fetchNewest = (entry: RepoEntry, cacheDir: string): Promise<string> =>
  inCheckout(entry, cacheDir, TIMEOUT_MS, undefined, async (git) => {
    await setOrigin(git, entry.url);
    await git("fetch", "--no-tags", "--no-recurse-submodules", "--depth", "1", "origin", "HEAD");
    await git("checkout", "-q", "--force", "--detach", "FETCH_HEAD");
  });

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
 * What a failure leaves or removes is up to fetchOne, which knows what was there before.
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
      result.failed.push({ slug: entry.slug, reason: (e as Error).message.split("\n")[0]! });
      log(`  nem sikerült: ${entry.slug}`);
    }
  }
  return result;
}
