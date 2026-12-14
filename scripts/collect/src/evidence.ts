import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { excludedKey, loadDataset, type Dataset, type Group, type Problem } from "@kreta-docs/schema";
import { CODE_REFS, type CodeRef } from "../../../apps/site/src/lib/code-refs.ts";
import { canonical } from "./canonical.ts";
import { extract, repoText, type Hit } from "./extract.ts";
import { keyOf, loadCorrections, type Correction } from "./addresses.ts";
import { appFilesOf, checkAdd, excludedFilesOf, loadManual, type Manual } from "./manual.ts";
import { loadRepos, type RepoEntry } from "./repos.ts";

type Pin = { slug: string; repo: string; commit: string };

const head = (dir: string): string => {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

/**
 * Checks every evidence line of the endpoints against the checked-out repositories:
 * the file and the line exist, and at least one line of each usage holds the endpoint (the others may show the call). Web pages are only checked for form.
 * Without `pins` the apps of the dataset are used. No network use.
 */
export function checkEvidence(ds: Dataset, repoDir: string, pins: Pin[] = ds.apps, manual: Manual = { add: [], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] }): Problem[] {
  const problems: Problem[] = [];
  const pinOf = new Map(pins.map((p) => [p.slug, p]));
  const state = new Map<string, "ok" | "reported">();
  const addedAt = new Map<string, Manual["add"][number]>();
  for (const a of manual.add) addedAt.set(`${a.app}\0${a.file}\0${a.line}\0${a.group}\0${keyOf(a)}`, a);
  const text = { slug: "", value: "" };
  const appHas = (slug: string) => (word: string) => {
    if (text.slug !== slug) {
      text.slug = slug;
      text.value = repoText(join(repoDir, slug), appFilesOf(manual, slug), excludedFilesOf(ds.excluded, slug));
    }
    return text.value.includes(word);
  };
  const excluded = new Set(ds.excluded.map((x) => excludedKey(x.app, x.file)));
  const hitsOf = new Map<string, { lines: number; hits: Hit[] } | null>();

  const readFile = (slug: string, file: string) => {
    const key = `${slug}\0${file}`;
    if (!hitsOf.has(key)) {
      const full = join(repoDir, slug, file);
      if (!existsSync(full)) hitsOf.set(key, null);
      else {
        const text = readFileSync(full, "utf8");
        hitsOf.set(key, { lines: text.split("\n").length - (text.endsWith("\n") ? 1 : 0), hits: extract(text, file) });
      }
    }
    return hitsOf.get(key)!;
  };

  for (const e of ds.endpoints) {
    const where = `endpoints/${e.id}.yaml`;
    const wanted = keyOf(e);
    e.usage.forEach((u, i) => {
      const seen: boolean[] = []; // for each evidence line that holds the endpoint: is it commented out?
      const notHolding: string[] = []; // lines that exist but do not hold it: only a problem when no line does
      const label = `usage[${i}] (${u.app})`;
      if (u.evidence.length === 0 && ["unchecked", "called", "defined-only"].includes(u.state)) {
        problems.push({ file: where, message: `${label}: state is ${u.state} but evidence is empty` });
      }
      u.evidence.forEach((ev, j) => {
        const at = `usage[${i}] (${u.app}).evidence[${j}]`;
        const bad = (message: string) => problems.push({ file: where, message: `${at}: ${message}` });
        if ("url" in ev) {
          let ok = false;
          try {
            ok = new URL(ev.url).protocol === "https:";
          } catch {}
          if (!ok) bad(`url "${ev.url}" is not an https address`);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.readOn)) bad(`readOn "${ev.readOn}" is not a date`);
          return;
        }
        const pin = pinOf.get(u.app);
        if (!pin) return void bad(`app "${u.app}" is not in the repository list`);
        if (!state.has(u.app)) {
          const dir = join(repoDir, u.app);
          if (!existsSync(dir)) {
            problems.push({ file: `repos/${u.app}`, message: `the repository of "${u.app}" is not checked out` });
            state.set(u.app, "reported");
          } else {
            const at0 = head(dir);
            if (at0 !== "" && at0 !== pin.commit) {
              problems.push({ file: `repos/${u.app}`, message: `checked out at ${at0}, not at the pinned commit ${pin.commit}` });
            }
            state.set(u.app, "ok");
          }
        }
        if (state.get(u.app) === "reported") return;

        if (excluded.has(excludedKey(u.app, ev.file))) return; // `check` reports it; the file is never opened
        const file = readFile(u.app, ev.file);
        if (!file) return void bad(`${ev.file} does not exist in ${u.app}`);
        if (ev.line > file.lines) return void bad(`${ev.file}:${ev.line} is past the end of the file (${file.lines} lines)`);
        const added = addedAt.get(`${u.app}\0${ev.file}\0${ev.line}\0${e.group}\0${wanted}`);
        if (added) {
          const lines = (f: string) => readFile(u.app, f) ? readFileSync(join(repoDir, u.app, f), "utf8").split("\n") : null;
          const message = checkAdd(added, lines, appHas(u.app));
          if (message) bad(`manual entry: ${message}`);
          else seen.push(added.commented === true);
          return;
        }
        const here = file.hits.filter((h) => {
          if (h.line !== ev.line) return false;
          const c = canonical(h.raw, pin.repo);
          return c !== null && c.group === e.group && keyOf(c) === wanted;
        });
        if (here.length === 0) notHolding.push(`${at}: ${ev.file}:${ev.line} does not hold this endpoint`);
        else seen.push(here.every((h) => h.commented));
      });
      if (seen.length === 0) for (const message of notHolding) problems.push({ file: where, message });
      if ((u.state === "unchecked" || u.state === "called") && seen.length > 0 && seen.every(Boolean)) {
        problems.push({ file: where, message: `${label}: ${u.state} but every evidence line is commented out` });
      }
    });
  }
  return problems;
}

/** The repo, url and commit of every app must be those of data/repos.yaml. */
export function checkApps(ds: Dataset, repos: RepoEntry[]): Problem[] {
  const problems: Problem[] = [];
  const pinOf = new Map(repos.map((r) => [r.slug, r]));
  for (const a of ds.apps) {
    const file = `apps/${a.slug}.yaml`;
    const pin = pinOf.get(a.slug);
    if (!pin) {
      problems.push({ file, message: `"${a.slug}" is not in repos.yaml` });
      continue;
    }
    for (const key of ["repo", "url", "commit"] as const) {
      if (a[key] !== pin[key]) problems.push({ file, message: `${key} is "${a[key]}", repos.yaml has "${pin[key]}"` });
    }
  }
  return problems;
}

/** Every research address must be an endpoint, a left-out entry or a correction; every correction must point at endpoints. */
export function checkAccounted(ds: Dataset, researchKeys: string[], corrections: Correction[]): Problem[] {
  const problems: Problem[] = [];
  const have = new Set(ds.endpoints.map((e) => keyOf(e)));
  const leftOut = new Set(ds.leftOut.map((l) => l.path.toLowerCase()));
  const fixed = new Set(corrections.map((c) => c.from.toLowerCase()));
  for (const key of researchKeys) {
    const k = key.toLowerCase();
    if (!have.has(k) && !leftOut.has(k) && !fixed.has(k)) {
      problems.push({ file: "research-keys.json", message: `${key}: not an endpoint, not left out and not corrected` });
    }
  }
  const ids = new Set(ds.endpoints.map((e) => e.id));
  for (const c of corrections) {
    for (const id of c.to) if (!ids.has(id)) problems.push({ file: "corrections.yaml", message: `${c.from}: target ${id} is not an endpoint` });
    if (have.has(c.from.toLowerCase())) problems.push({ file: "corrections.yaml", message: `${c.from}: is corrected but still an endpoint` });
  }
  return problems;
}

/** Every hand-added address must be in the dataset (or left out) with its line as evidence; every ignored line must exist. */
export function checkManual(ds: Dataset, manual: Manual, repoDir: string): Problem[] {
  const problems: Problem[] = [];
  const leftOut = new Set(ds.leftOut.map((l) => l.path.toLowerCase()));
  const lineCount = (app: string, file: string): number | null => {
    const full = join(repoDir, app, file);
    if (!existsSync(full)) return null;
    const t = readFileSync(full, "utf8");
    return t.split("\n").length - (t.endsWith("\n") ? 1 : 0);
  };
  for (const a of manual.add) {
    const at = `manual.yaml add ${a.app} ${a.file}:${a.line} ${a.path}`;
    if (leftOut.has(keyOf(a))) continue;
    const e = ds.endpoints.find((x) => x.group === a.group && keyOf(x) === keyOf(a));
    if (!e) {
      problems.push({ file: "manual.yaml", message: `${at}: there is no such endpoint` });
      continue;
    }
    const u = e.usage.find((x) => x.app === a.app);
    if (!u?.evidence.some((ev) => "file" in ev && ev.file === a.file && ev.line === a.line)) {
      problems.push({ file: "manual.yaml", message: `${at}: the line is not evidence of ${e.id}` });
    }
  }
  for (const f of [...manual.ignoreFiles, ...manual.docFiles, ...manual.appFiles]) {
    if (lineCount(f.app, f.file) === null) problems.push({ file: "manual.yaml", message: `${f.app} ${f.file}: the file does not exist` });
  }
  for (const i of manual.ignore) {
    const n = lineCount(i.app, i.file);
    if (n === null || i.line > n) problems.push({ file: "manual.yaml", message: `ignore ${i.app} ${i.file}:${i.line}: the line does not exist` });
  }
  return problems;
}

/** Every excluded file must exist in the pinned checkout (an app that is not checked out is skipped): otherwise the entry is stale. */
export function checkExcludedFiles(ds: Dataset, repoDir: string): Problem[] {
  return ds.excluded.flatMap((x, i) =>
    existsSync(join(repoDir, x.app)) && !existsSync(join(repoDir, x.app, x.file))
      ? [{ file: "excluded-sources.yaml", message: `excluded[${i}] (${x.app}): the file does not exist in the checkout` }] : []);
}

/** Every line the text pages name as a source must hold the text that is expected there. */
export function checkCodeRefs(refs: Record<string, readonly CodeRef[]>, ds: Dataset, repoDir: string): Problem[] {
  const excluded = new Set(ds.excluded.map((x) => excludedKey(x.app, x.file)));
  const messageOf = ([app, file, line, text]: CodeRef): string | null => {
    if (!ds.apps.some((a) => a.slug === app)) return `: unknown app "${app}"`;
    if (excluded.has(excludedKey(app, file))) return ` (${app}): points to an excluded source`;
    if (text.trim() === "") return `: ${app} ${file}:${line} has no expected text`;
    const full = join(repoDir, app, file);
    if (!existsSync(full)) return `: ${app} ${file}: the file does not exist`;
    const found = readFileSync(full, "utf8").split("\n")[line - 1];
    return found?.includes(text) ? null : `: ${app} ${file}:${line} does not hold "${text}"`;
  };
  return Object.entries(refs).flatMap(([name, list]) => list.flatMap((ref, i) => {
    const message = messageOf(ref);
    return message === null ? [] : [{ file: "apps/site/src/lib/code-refs.ts", message: `${name}[${i}]${message}` }];
  }));
}

export function runEvidence(args: { data: string; cache: string; group?: Group }) {
  const ds = loadDataset(args.data);
  const pins = loadRepos(args.data);
  const keys = JSON.parse(readFileSync(join(import.meta.dir, "..", "research-keys.json"), "utf8")) as string[];
  const manual = loadManual(args.data);
  const g = args.group;
  const scoped = g ? { ...ds, endpoints: ds.endpoints.filter((e) => e.group === g) } : ds;
  const problems = [
    ...checkApps(ds, pins),
    ...checkExcludedFiles(ds, args.cache),
    ...checkEvidence(scoped, args.cache, pins, manual),
    ...checkCodeRefs(CODE_REFS, ds, args.cache),
    ...checkManual(ds, g ? { ...manual, add: manual.add.filter((a) => a.group === g) } : manual, args.cache),
    ...(g ? [] : checkAccounted(ds, keys, loadCorrections(args.data))),
  ].map((p) => `${p.file}: ${p.message}`);
  console.log(`Végpont: ${scoped.endpoints.length}, kihagyott: ${ds.leftOut.length}, kutatási cím: ${keys.length}`);
  const unchecked = manual.add.filter((a) => a.wordsNotChecked !== undefined).length;
  if (unchecked > 0) console.log(`Kézi bejegyzés a szavak ellenőrzése nélkül: ${unchecked}`);
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    console.error(`${problems.length} hiba a bizonyítékokban.`);
    process.exit(1);
  }
  console.log("Rendben: minden bizonyíték létezik a rögzített változatban.");
}
