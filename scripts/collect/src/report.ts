import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadDataset, type Dataset } from "@kreta-docs/schema";
import { canonical } from "./canonical.ts";
import { extractRepo, repoText, type Hit } from "./extract.ts";
import { keyOf } from "./import.ts";
import { appFilesOf, checkAdd, excludedFilesOf, loadManual, type Add, type Manual } from "./manual.ts";
import { fetchAll, fetchNewest, loadRepos, type RepoEntry } from "./repos.ts";

/**
 * What the newest code of one app holds. `repo` is owner/name, needed to read the addresses.
 * `manual` are the hand-written entries of data/manual.yaml that still hold in this code: the pattern search cannot see them.
 */
export type Found = { app: string; repo: string; hits: Hit[]; manual?: Add[] };
export type Changes = { added: string[]; gone: string[]; changed: string[] };

const CHECKED = new Set(["unchecked", "called", "defined-only"]);
const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Compares the dataset with the newest code of the apps in `found`. Every line starts with the app:
 * `<app>: <group> <address>`. Only apps in `found` are looked at, and commented-out addresses are ignored.
 * added: an address no endpoint of its group has yet. gone: an address the app's usage names that the code no longer holds.
 * changed: the address is still there, but none of the usage's evidence lines holds it any more.
 */
export function report(old: Dataset, found: Found[]): Changes {
  const known = new Set(old.endpoints.map((e) => `${e.group}\0${keyOf(e)}`));
  const out: Changes = { added: [], gone: [], changed: [] };
  for (const f of found) {
    const here = new Map<string, { group: string; label: string; lines: Set<string> }>();
    for (const h of f.hits) {
      if (h.commented) continue;
      const c = canonical(h.raw, f.repo);
      if (!c) continue;
      const key = `${c.group}\0${keyOf(c)}`;
      const entry = here.get(key) ?? { group: c.group, label: `${c.group} ${c.host}${c.path}`, lines: new Set() };
      entry.lines.add(`${h.file}:${h.line}`);
      here.set(key, entry);
    }
    for (const a of f.manual ?? []) {
      if (a.commented) continue;
      const key = `${a.group}\0${keyOf(a)}`;
      const entry = here.get(key) ?? { group: a.group, label: `${a.group} ${a.host}${a.path}`, lines: new Set() };
      entry.lines.add(`${a.file}:${a.line}`);
      here.set(key, entry);
    }
    for (const [key, entry] of here) if (!known.has(key)) out.added.push(`${f.app}: ${entry.label}`);
    for (const e of old.endpoints) {
      const key = `${e.group}\0${keyOf(e)}`;
      const label = `${e.group} ${e.host}${e.path}`;
      for (const u of e.usage) {
        if (u.app !== f.app || !CHECKED.has(u.state)) continue;
        const lines = u.evidence.flatMap((ev) => ("file" in ev ? [`${ev.file}:${ev.line}`] : []));
        if (lines.length === 0) continue;
        const now = here.get(key);
        if (!now) out.gone.push(`${f.app}: ${label}`);
        else if (!lines.some((l) => now.lines.has(l))) out.changed.push(`${f.app}: ${label} ${lines.join(", ")}`);
      }
    }
  }
  for (const list of [out.added, out.gone, out.changed]) list.sort(byCode);
  return out;
}

const NO_MANUAL: Manual = { add: [], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] };

/** Reads the checked-out folders of the given repositories: no excluded file, no test file, nothing is run or changed. */
export function scanNewest(ds: Dataset, repos: RepoEntry[], cacheDir: string, manual: Manual = NO_MANUAL): Found[] {
  return repos.map((r) => {
    const dir = join(cacheDir, r.slug);
    const appFiles = appFilesOf(manual, r.slug);
    const excluded = excludedFilesOf(ds.excluded, r.slug);
    const read = (file: string) => (excluded.has(file.toLowerCase()) || !existsSync(join(dir, file)) ? null : readFileSync(join(dir, file), "utf8").split("\n"));
    let text: string | null = null;
    const appHas = (word: string) => (text ??= repoText(dir, appFiles, excluded)).includes(word);
    return {
      app: r.slug,
      repo: r.repo,
      hits: extractRepo(dir, appFiles, excluded),
      manual: manual.add.filter((a) => a.app === r.slug && checkAdd(a, read, appHas) === null),
    };
  });
}


const SECTIONS: [keyof Changes, string][] = [
  ["added", "Új címek (a készletben még nincs)"],
  ["gone", "Már nem található címek"],
  ["changed", "Mozgott sorok (a cím megvan, a megadott sorokban már nem)"],
];

/** The Hungarian text of the result, grouped by app. */
export function reportText(changes: Changes, unread: { slug: string; reason: string }[]): string {
  const lines: string[] = [];
  const total = changes.added.length + changes.gone.length + changes.changed.length;
  for (const [name, title] of SECTIONS) {
    const byApp = new Map<string, string[]>();
    for (const item of changes[name]) {
      const at = item.indexOf(": ");
      const list = byApp.get(item.slice(0, at)) ?? [];
      list.push(item.slice(at + 2));
      byApp.set(item.slice(0, at), list);
    }
    if (byApp.size === 0) continue;
    lines.push(`${title}:`);
    for (const [app, items] of byApp) {
      lines.push(`  ${app}`);
      for (const item of items) lines.push(`    ${item}`);
    }
  }
  if (total === 0) lines.push("Nincs változás a vizsgált tárolókban.");
  for (const u of unread) lines.push(`Nem olvasható tároló: ${u.slug}: ${u.reason}`);
  return lines.join("\n");
}

/** `bun run collect report`: fetches the newest commits into their own folder and prints the changes. Never writes data/. */
export async function runReport(args: { data: string; newest: string; only?: string }): Promise<void> {
  const ds = loadDataset(args.data);
  const all = loadRepos(args.data);
  const repos = args.only === undefined ? all : all.filter((r) => r.slug === args.only);
  if (repos.length === 0) {
    console.error(`Nincs ilyen tároló: ${args.only}`);
    process.exit(1);
  }
  const result = await fetchAll(repos, args.newest, { minFreeBytes: 2e9, fetchOne: fetchNewest, log: console.log });
  const read = repos.filter((r) => result.fetched.includes(r.slug));
  const unread = [
    ...result.failed.map((f) => ({ slug: f.slug, reason: f.reason })),
    ...result.notStarted.map((slug) => ({ slug, reason: "kevés a szabad hely" })),
  ];
  console.log(reportText(report(ds, scanNewest(ds, read, args.newest, loadManual(args.data))), unread));
}
