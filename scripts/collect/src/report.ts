import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadDataset, type Dataset } from "@kreta-docs/schema";
import { addHit, keyOf, loadCorrections, readLeftOut, skipRules, type Correction, type Index, type Located } from "./addresses.ts";
import { extractRepo, repoText, type Hit } from "./extract.ts";
import { appFilesOf, checkAdd, excludedFilesOf, loadManual, type Add, type Manual } from "./manual.ts";
import { fetchAll, fetchNewest, loadRepos, MIN_FREE_BYTES, type RepoEntry } from "./repos.ts";

/**
 * What the newest code of one app holds. `repo` is owner/name, needed to read the addresses.
 * `ignored` are the hits that data/manual.yaml tells the importer to skip: they make no new address, but a hand-written usage may still stand on them.
 * `manual` are the hand-written entries of data/manual.yaml that still hold in this code: the pattern search cannot see them.
 */
export type Found = { app: string; repo: string; hits: Hit[]; ignored?: Hit[]; manual?: Add[] };
export type Changes = { added: string[]; gone: string[]; changed: string[] };
/** What the importer leaves out or moves: the left-out keys and the corrections of data/. */
export type Rules = { leftOut: ReadonlySet<string>; corrections: readonly Correction[] };

const NO_RULES: Rules = { leftOut: new Set(), corrections: [] };
const LIVE = new Set(["unchecked", "called"]);
const CHECKED = new Set(["unchecked", "called", "defined-only"]);
const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The rules of a data folder, read the way the importer reads them. */
export const reportRules = (dataDir: string, ds: Dataset): Rules => ({
  leftOut: new Set([...readLeftOut(dataDir), ...ds.leftOut.map((l) => l.path.toLowerCase())]),
  corrections: loadCorrections(dataDir),
});

/**
 * Compares the dataset with the newest code of the apps in `found`, with the importer's own rules.
 * Every line starts with the app. added: an address that no endpoint has, that is not left out and not corrected
 * (commented-out addresses count, as in the import). gone: a usage whose address the code no longer holds; a
 * defined-only usage stays while any line, even a commented one, holds it. changed: the address is still there,
 * but none of the usage's evidence lines holds it; one line per file with the count, since one insertion moves them all.
 */
export function report(old: Dataset, found: Found[], rules: Rules = NO_RULES): Changes {
  const known = new Set(old.endpoints.map((e) => `${e.group} ${keyOf(e)}`));
  const corrected = new Map(rules.corrections.map((c) => [c.from.toLowerCase(), c.to]));
  const out: Changes = { added: [], gone: [], changed: [] };
  for (const f of found) {
    const index: Index = new Map();
    for (const h of f.hits) addHit(index, f.repo, h, () => false);
    for (const a of f.manual ?? []) {
      const list = index.get(`${a.group} ${keyOf(a)}`) ?? [];
      list.push({ file: a.file, line: a.line, commented: a.commented === true, doc: false, address: "confirmed", path: a.path });
      index.set(`${a.group} ${keyOf(a)}`, list);
    }
    const present: Index = new Map([...index].map(([k, v]) => [k, [...v]]));
    for (const h of f.ignored ?? []) addHit(present, f.repo, h, () => false);
    const viaCorrection = new Map<string, Located[]>();
    for (const [gk, hits] of present) {
      const key = gk.slice(gk.indexOf(" ") + 1);
      if (rules.leftOut.has(key)) continue;
      const to = corrected.get(key);
      if (to) for (const id of to) viaCorrection.set(id, [...(viaCorrection.get(id) ?? []), ...hits]);
      else if (!known.has(gk) && index.has(gk)) out.added.push(`${f.app}: ${gk}`);
    }
    const movedFiles = new Map<string, number>();
    for (const e of old.endpoints) {
      for (const u of e.usage) {
        if (u.app !== f.app || !CHECKED.has(u.state)) continue;
        const lines = u.evidence.flatMap((ev) => ("file" in ev ? [ev] : []));
        if (lines.length === 0) continue;
        const hits = [...(present.get(`${e.group} ${keyOf(e)}`) ?? []), ...(viaCorrection.get(e.id) ?? [])];
        const holding = LIVE.has(u.state) ? hits.filter((h) => !h.commented) : hits;
        if (holding.length === 0) {
          out.gone.push(`${f.app}: ${e.group} ${keyOf(e)}`);
        } else if (!lines.some((ev) => holding.some((h) => h.file === ev.file && h.line === ev.line))) {
          for (const file of new Set(lines.map((ev) => ev.file))) movedFiles.set(file, (movedFiles.get(file) ?? 0) + 1);
        }
      }
    }
    for (const [file, n] of movedFiles) out.changed.push(`${f.app}: ${file}: ${n} cím sora elmozdult`);
  }
  for (const list of [out.added, out.gone, out.changed]) list.sort(byCode);
  return out;
}

const NO_MANUAL: Manual = { add: [], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] };

/** Reads the checked-out folders of the given repositories: no skipped, excluded or test file, nothing is run or changed. */
export function scanNewest(ds: Dataset, repos: RepoEntry[], cacheDir: string, manual: Manual = NO_MANUAL): Found[] {
  const skipFor = skipRules(manual, (slug) => excludedFilesOf(ds.excluded, slug));
  return repos.map((r) => {
    const dir = join(cacheDir, r.slug);
    const appFiles = appFilesOf(manual, r.slug);
    const excluded = excludedFilesOf(ds.excluded, r.slug);
    const skip = skipFor(r.slug);
    const read = (file: string) => (excluded.has(file.toLowerCase()) || !existsSync(join(dir, file)) ? null : readFileSync(join(dir, file), "utf8").split("\n"));
    let text: string | null = null;
    const appHas = (word: string) => (text ??= repoText(dir, appFiles, excluded)).includes(word);
    const all = extractRepo(dir, appFiles, excluded);
    return {
      app: r.slug,
      repo: r.repo,
      hits: all.filter((h) => !skip(h.file, h.line)),
      ignored: all.filter((h) => skip(h.file, h.line)),
      manual: manual.add.filter((a) => a.app === r.slug && checkAdd(a, read, appHas) === null),
    };
  });
}

const SECTIONS: [keyof Changes, string][] = [
  ["added", "Új címek (a készletben még nincs)"],
  ["gone", "Már nem található címek"],
  ["changed", "Elmozdult sorok (a cím megvan, a megadott sorokban már nem)"],
];

/** The Hungarian text of the result, grouped by app and then by kind. */
export function reportText(changes: Changes, unread: { slug: string; reason: string }[], readAny = true): string {
  const byApp = new Map<string, Map<string, string[]>>();
  for (const [name, title] of SECTIONS) {
    for (const item of changes[name]) {
      const at = item.indexOf(": ");
      const kinds = byApp.get(item.slice(0, at)) ?? new Map<string, string[]>();
      kinds.set(title, [...(kinds.get(title) ?? []), item.slice(at + 2)]);
      byApp.set(item.slice(0, at), kinds);
    }
  }
  const lines: string[] = [];
  for (const app of [...byApp.keys()].sort(byCode)) {
    lines.push(app);
    for (const [, title] of SECTIONS) {
      const items = byApp.get(app)!.get(title);
      if (!items) continue;
      lines.push(`  ${title}:`);
      for (const item of items) lines.push(`    ${item}`);
    }
  }
  if (!readAny) lines.push("Nem olvastunk be egy tárolót sem.");
  else if (byApp.size === 0) lines.push("Nincs változás a vizsgált tárolókban.");
  for (const u of unread) lines.push(`Nem olvasható tároló: ${u.slug}: ${u.reason}`);
  return lines.join("\n");
}

export type ReportDeps = {
  fetchOne?: (entry: RepoEntry, cacheDir: string) => Promise<string>;
  log?: (line: string) => void;
};

/**
 * `bun run collect report`: fetches the newest commits into their own folder and prints the changes.
 * Never writes data/. Returns the exit code: 0 when it only reports, 1 when no repository could be read or the name is unknown.
 */
export async function runReport(args: { data: string; newest: string; only?: string }, deps: ReportDeps = {}): Promise<number> {
  const log = deps.log ?? console.log;
  const ds = loadDataset(args.data);
  const all = loadRepos(args.data);
  const repos = args.only === undefined ? all : all.filter((r) => r.slug === args.only);
  if (repos.length === 0) {
    log(`Nincs ilyen tároló: ${args.only}`);
    return 1;
  }
  const result = await fetchAll(repos, args.newest, { minFreeBytes: MIN_FREE_BYTES, fetchOne: deps.fetchOne ?? fetchNewest, log });
  const read = repos.filter((r) => result.fetched.includes(r.slug));
  const unread = [
    ...result.failed.map((f) => ({ slug: f.slug, reason: f.reason })),
    ...result.notStarted.map((slug) => ({ slug, reason: "kevés a szabad hely" })),
  ];
  const changes = report(ds, scanNewest(ds, read, args.newest, loadManual(args.data)), reportRules(args.data, ds));
  log(reportText(changes, unread, read.length > 0));
  return read.length === 0 ? 1 : 0;
}
