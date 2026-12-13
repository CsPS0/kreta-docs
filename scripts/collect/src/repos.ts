import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { DataError } from "@kreta-docs/schema";
import { parse } from "yaml";
import { z } from "zod";

const run = promisify(execFile);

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

/**
 * Makes sure cacheDir/<slug> holds entry.commit and returns that folder.
 * Nothing in the repository is run: no hooks, no LFS downloads, no symlinks, no submodules.
 */
export async function fetchRepo(entry: RepoEntry, cacheDir: string): Promise<string> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.slug)) throw new Error(`unsafe slug: ${entry.slug}`);
  if (!/^[0-9a-f]{40}$/.test(entry.commit)) throw new Error(`commit must be a full hash: ${entry.commit}`);
  if (entry.url === "" || entry.url.startsWith("-")) throw new Error(`unsafe url: ${entry.url}`);

  const noHooks = resolve(cacheDir, ".no-hooks");
  mkdirSync(noHooks, { recursive: true });
  const dir = resolve(cacheDir, entry.slug);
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
        { cwd: dir, env: { ...process.env, ...GIT_ENV }, maxBuffer: 64 * 1024 * 1024 },
      )
    ).stdout.trim();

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
  } catch {
    await git(...fetch, "origin"); // the server refused the hash: take the full history
  }
  try {
    await git("checkout", "-q", "--force", "--detach", entry.commit);
  } catch {
    throw new Error(`commit ${entry.commit} not found in ${entry.url}`);
  }
  return dir;
}
