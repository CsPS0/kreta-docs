import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadDataset, type Dataset, type Problem } from "@kreta-docs/schema";
import { canonical } from "./canonical.ts";
import { extract, type Hit } from "./extract.ts";
import { keyOf } from "./import.ts";
import { loadRepos } from "./repos.ts";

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
 * the file and the line exist, and that line holds the endpoint. Web pages are only checked for form.
 * Without `pins` the apps of the dataset are used. No network use.
 */
export function checkEvidence(ds: Dataset, repoDir: string, pins: Pin[] = ds.apps): Problem[] {
  const problems: Problem[] = [];
  const pinOf = new Map(pins.map((p) => [p.slug, p]));
  const state = new Map<string, "ok" | "reported">();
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

        const file = readFile(u.app, ev.file);
        if (!file) return void bad(`${ev.file} does not exist in ${u.app}`);
        if (ev.line > file.lines) return void bad(`${ev.file}:${ev.line} is past the end of the file (${file.lines} lines)`);
        const found = file.hits.some((h) => {
          if (h.line !== ev.line) return false;
          const c = canonical(h.raw, pin.repo);
          return c !== null && c.group === e.group && keyOf(c) === wanted;
        });
        if (!found) bad(`${ev.file}:${ev.line} does not hold this endpoint`);
      });
    });
  }
  return problems;
}

export function runEvidence(args: { data: string; cache: string; research: string }) {
  const ds = loadDataset(args.data);
  const pins = loadRepos(args.data);
  const problems = checkEvidence(ds, args.cache, pins).map((p) => `${p.file}: ${p.message}`);
  const total = ds.endpoints.length + ds.leftOut.length;
  console.log(`Végpont: ${ds.endpoints.length}, kihagyott: ${ds.leftOut.length}, összesen: ${total}`);
  if (existsSync(args.research)) {
    const expected = Object.keys(JSON.parse(readFileSync(args.research, "utf8")).endpoints).length;
    if (total !== expected) problems.push(`összeg: ${total} jelölt van, a kutatásban ${expected}`);
  }
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    console.error(`${problems.length} hiba a bizonyítékokban.`);
    process.exit(1);
  }
  console.log("Rendben: minden bizonyíték létezik a rögzített változatban.");
}
