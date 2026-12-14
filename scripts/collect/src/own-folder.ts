import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

// The downloads overwrite what is in their folder. So this tool works only in a folder that it made itself.

/** Stands in the .git folder of every checkout of this tool, where it does not change the checkout. */
export const MARKER = "kreta-docs-collect";

/** The folder's one real path: without links, \\?\ and short names. Of what does not exist yet, the part that exists is real. */
export function realPath(path: string): string {
  const missing: string[] = [];
  for (let at = resolve(path); ; at = dirname(at)) {
    try {
      return join(realpathSync.native(at), ...missing);
    } catch (e) {
      if (dirname(at) === at) throw e;
      missing.unshift(basename(at));
    }
  }
}

const isUnder = (path: string, folder: string): boolean => {
  const rel = relative(folder.toLowerCase(), path.toLowerCase());
  return rel === "" || (rel !== ".." && !/^\.\.[\\/]/.test(rel) && !isAbsolute(rel));
};

/** True when `path` is `folder` or inside it, as it is written or as it really is; case, slashes, `..` and links do not matter. */
export const isInside = (path: string, folder: string): boolean =>
  isUnder(resolve(path), resolve(folder)) || isUnder(realPath(path), realPath(folder));

/** Where a checkout from before the marker is accepted: <root>/.cache/repos, with this origin. */
export type OldCache = { root: string; url: string };

const statOf = (path: string) => lstatSync(path, { throwIfNoEntry: false });

function originOf(dir: string): string {
  try {
    // the file itself, so that git does not look for a repository in the folders above
    return execFileSync("git", ["config", "--file", join(dir, ".git", "config"), "--get-all", "remote.origin.url"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const isOldCheckout = (dir: string, { root, url }: OldCache): boolean =>
  realPath(dir) === join(realPath(root), ".cache", "repos", basename(dir)) && originOf(dir) === url;

const refusal = (dir: string) =>
  new Error(`Nem ez az eszköz hozta létre ezt a mappát, ezért nem nyúl hozzá: ${dir}. Adj meg másik mappát (--cache, --newest vagy KRETA_DOCS_CACHE).`);

/**
 * Makes <cacheDir>/<slug> a folder that may be overwritten, or throws and changes nothing. It may be when it is
 * not there yet, when it is empty, when it has our marker, or when it is an old checkout in the default cache.
 * `undo` removes what this call and the work after it made, and nothing that was there before.
 */
export function claimFolder(cacheDir: string, slug: string, old?: OldCache): { dir: string; undo: () => void } {
  const dir = resolve(cacheDir, slug);
  const marker = join(dir, ".git", MARKER);
  const stat = statOf(dir);
  const mark = () => writeFileSync(marker, "Created by `bun run collect`, which overwrites this folder.\n");

  if (stat !== undefined) {
    if (!stat.isDirectory()) throw refusal(dir); // a file, or a link to some other folder
    if (readdirSync(dir).length > 0) {
      const ownGit = statOf(join(dir, ".git"))?.isDirectory() === true; // a .git file belongs to a repository elsewhere
      if (ownGit && statOf(marker)?.isFile()) return { dir, undo: () => {} };
      if (!ownGit || !old || !isOldCheckout(dir, old)) throw refusal(dir);
      mark();
      return { dir, undo: () => {} };
    }
  }

  const undo = () => {
    try {
      for (const name of readdirSync(dir)) rmSync(join(dir, name), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      if (stat === undefined) rmSync(dir, { recursive: true, force: true });
    } catch {
      if (existsSync(join(dir, ".git"))) mark(); // a program still holds a file: the next run goes on from here
    }
  };
  mkdirSync(join(dir, ".git"), { recursive: true });
  mark(); // before anything else, so that a run that is cut off leaves a folder we know
  return { dir, undo };
}
