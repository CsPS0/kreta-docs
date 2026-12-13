import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  DataError, GroupSchema, LeftOutSchema, MethodSchema,
  type Evidence, type Group, type Method, type Usage,
} from "@kreta-docs/schema";
import { Document, parse, parseDocument, visit } from "yaml";
import { z } from "zod";
import { canonical, type Candidate } from "./canonical.ts";
import { extract, extractRepo } from "./extract.ts";
import { fetchAll, loadRepos, type RepoEntry } from "./repos.ts";

const ResearchEndpointSchema = z.object({
  group: GroupSchema,
  code: z.record(z.string(), z.array(z.string())),
  docs: z.record(z.string(), z.array(z.string())),
  nzx: z.string().nullable(),
  method: z.array(MethodSchema),
});
export const ResearchSchema = z.object({
  generated: z.string(),
  commits: z.record(z.string(), z.string()),
  endpoints: z.record(z.string(), ResearchEndpointSchema),
});
export type Research = z.infer<typeof ResearchSchema>;
export type ResearchEndpoint = z.infer<typeof ResearchEndpointSchema>;

export type ImportSummary = {
  created: number;
  extended: number;
  unchanged: number;
  leftOut: number;
  byGroup: Record<string, number>;
  ties: { id: string; spellings: string[] }[];
  refound: { app: string; id: string; from: string; to: string }[];
  unlocated: { app: string; id: string; line: string }[];
  notFetched: string[];
};

const PREFIXES: Record<Group, string> = {
  mobile: "/ellenorzo/v3/", eadmin: "/api/v1/", "eadmin-web": "/api/bff/", "dkt-mobil": "/dktapi/mobil/",
  dkt: "/dktapi/", "dkt-web": "/dktapi/", teacher: "/naplo/", web: "/api/",
  idp: "", files: "", global: "", config: "", legacy: "",
};

/** The file name of an endpoint: the path without the group's prefix, as lowercase words. */
export function slugFor(path: string, group: Group): string {
  const prefix = PREFIXES[group];
  const rest = path.toLowerCase().startsWith(prefix) ? path.slice(prefix.length) : path;
  return rest.replaceAll("{}", "id").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

const YAML_WORDS = /^(y|n|yes|no|on|off|true|false|null|~)$/i;
const NUMBER_LIKE = /^[-+.]?\d[\d_.:eExXoObBa-fA-F+-]*$/;

/** Writes data as YAML. Text another YAML reader could take for a word or a number is quoted. */
export function toYaml(data: unknown): string {
  const doc = new Document(data);
  visit(doc, {
    Scalar(_key, node) {
      if (typeof node.value === "string" && (YAML_WORDS.test(node.value) || NUMBER_LIKE.test(node.value))) {
        node.type = "QUOTE_DOUBLE";
      }
    },
  });
  return doc.toString({ lineWidth: 0 });
}

/** The research's key for an address: host (or {school}) and path, lowercase. */
export const keyOf = (c: Pick<Candidate, "host" | "path">): string =>
  `${c.host === "school" ? "{school}" : c.host}${c.path}`.toLowerCase();

const splitKey = (key: string): { host: string; path: string } => {
  const school = key.startsWith("{school}");
  const at = school ? "{school}".length : key.indexOf("/");
  return { host: school ? "school" : key.slice(0, at), path: key.slice(at) };
};

const RSFILC_NAME = "jarjk_rsfilc";
const ECKRETA_PREFIX = "ekreta-0.4.5/";
const DOCS_SOURCES: Record<string, string> = {
  "kreten-desktop": "kreten-desktop-docs",
  "kreta-student-ios-app": "kreta-student-ios-docs",
};
const READ_ON = "2026-12-13";

type Located = {
  file: string; line: number; commented: boolean; address: Candidate["address"]; path: string;
};
type Index = Map<string, Located[]>;

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function buildIndex(dir: string, repo: string): Index {
  const index: Index = new Map();
  for (const hit of extractRepo(dir)) {
    const c = canonical(hit.raw, repo);
    if (!c) continue;
    const id = `${c.group} ${keyOf(c)}`;
    const list = index.get(id) ?? [];
    list.push({ file: hit.file, line: hit.line, commented: hit.commented, address: c.address, path: c.path });
    index.set(id, list);
  }
  return index;
}

/** The walk skips some folders (specs, test); a line the research names there is read from its file. */
function scanFile(dir: string, file: string, repo: string): Map<string, Located[]> {
  const found: Index = new Map();
  const full = join(dir, file);
  if (!existsSync(full)) return found;
  for (const hit of extract(readFileSync(full, "utf8"), file)) {
    const c = canonical(hit.raw, repo);
    if (!c) continue;
    const id = `${c.group} ${keyOf(c)}`;
    found.set(id, [...(found.get(id) ?? []), { file, line: hit.line, commented: hit.commented, address: c.address, path: c.path }]);
  }
  return found;
}

const parseLine = (text: string): [string, number] => {
  const at = text.lastIndexOf(":");
  return [text.slice(0, at), Number(text.slice(at + 1))];
};

function readLeftOut(dataDir: string): Set<string> {
  const file = join(dataDir, "left-out.yaml");
  if (!existsSync(file)) return new Set();
  const result = z.array(LeftOutSchema).safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) throw new DataError(result.error.issues.map((i) => `left-out.yaml: ${i.path.join(".")}: ${i.message}`));
  return new Set(result.data.map((l) => l.path.toLowerCase()));
}

export function importEndpoints(research: Research, repoDir: string, dataDir: string): ImportSummary {
  const repos = loadRepos(dataDir);
  const bySlug = new Map(repos.map((r) => [r.slug, r]));
  const slugOf = new Map(repos.map((r) => [r.repo.replace("/", "_"), r.slug]));
  const leftOut = readLeftOut(dataDir);

  const summary: ImportSummary = {
    created: 0, extended: 0, unchanged: 0, leftOut: 0, byGroup: {}, ties: [], refound: [], unlocated: [], notFetched: [],
  };

  // which endpoints, and where their files go
  const keys = Object.keys(research.endpoints).sort(byCode);
  const planned: { key: string; id: string; rel: string }[] = [];
  const seenSlug = new Map<string, string>();
  const clashes: string[] = [];
  for (const key of keys) {
    if (leftOut.has(key.toLowerCase())) {
      summary.leftOut++;
      continue;
    }
    const group = research.endpoints[key]!.group;
    const slug = slugFor(splitKey(key).path, group);
    const id = `${group}/${slug}`;
    if (slug === "") clashes.push(`${key}: the path leaves nothing for a file name`);
    const other = seenSlug.get(id);
    if (other !== undefined) clashes.push(`${id}: ${other} and ${key} give the same file name`);
    seenSlug.set(id, key);
    planned.push({ key, id, rel: join("endpoints", group, `${slug}.yaml`) });
  }
  if (clashes.length > 0) throw new DataError(clashes);

  const indexes = new Map<string, Index | null>();
  const indexOf = (slug: string): Index | null => {
    if (!indexes.has(slug)) {
      const dir = join(repoDir, slug);
      indexes.set(slug, existsSync(dir) ? buildIndex(dir, bySlug.get(slug)!.repo) : null);
    }
    return indexes.get(slug)!;
  };
  const missing = new Set<string>();

  for (const { key, id, rel } of planned) {
    const e = research.endpoints[key]!;
    const { host } = splitKey(key);
    const wanted = `${e.group} ${key}`;
    const sources = new Set<string>();
    if (e.nzx) sources.add("nzx");

    // research name -> app slug -> its lines
    const linesByApp = (kind: "code" | "docs") => {
      const out = new Map<string, string[]>();
      for (const [name, lines] of Object.entries(e[kind])) {
        const add = (slug: string, line: string) => out.set(slug, [...(out.get(slug) ?? []), line]);
        if (name === RSFILC_NAME) {
          for (const line of lines) line.startsWith(ECKRETA_PREFIX) ? add("ekreta-rs", line) : add("rsfilc", line);
          if (lines.length === 0) add("rsfilc", "");
          continue;
        }
        const slug = slugOf.get(name);
        if (!slug) throw new DataError([`${id}: the research names a repository that is not in repos.yaml: ${name}`]);
        out.set(slug, lines);
      }
      return out;
    };
    const code = linesByApp("code");
    const docs = linesByApp("docs");

    const locate = (slug: string, lines: string[]) => {
      const index = indexOf(slug);
      const evidence: Evidence[] = [];
      const found: Located[] = [];
      const isCrate = slug === "ekreta-rs";
      const parsed = lines.filter((l) => l !== "").map((l) => parseLine(isCrate ? l.slice(ECKRETA_PREFIX.length) : l));
      if (index === null) {
        missing.add(slug);
        for (const [file, line] of parsed) evidence.push(isCrate ? docsRs(file, line) : { file, line });
        return { evidence, found };
      }
      const matches = [...(index.get(wanted) ?? [])];
      const repoName = bySlug.get(slug)!.repo;
      const indexed = new Set(matches.map((m) => m.file));
      for (const file of new Set(parsed.map(([f]) => f))) {
        if (indexed.has(file)) continue;
        for (const m of scanFile(join(repoDir, slug), file, repoName).get(wanted) ?? []) {
          if (!matches.some((x) => x.file === m.file && x.line === m.line)) matches.push(m);
        }
      }
      const used = new Set<Located>();
      const pending: [string, number][] = [];
      for (const [file, line] of parsed) {
        const hit = matches.find((m) => m.file === file && m.line === line);
        if (hit) {
          used.add(hit);
          found.push(hit);
        } else pending.push([file, line]);
      }
      for (const [file, line] of pending) {
        const free = matches.filter((m) => !used.has(m));
        const same = free.filter((m) => m.file === file).sort((a, b) => Math.abs(a.line - line) - Math.abs(b.line - line));
        const hit = same[0] ?? free[0];
        if (hit) {
          used.add(hit);
          found.push(hit);
          summary.refound.push({ app: slug, id, from: `${file}:${line}`, to: `${hit.file}:${hit.line}` });
        } else if (isCrate) {
          evidence.push(docsRs(file, line));
        } else {
          summary.unlocated.push({ app: slug, id, line: `${file}:${line}` });
        }
      }
      for (const h of found) evidence.push({ file: h.file, line: h.line });
      return { evidence, found };
    };

    const usages: Usage[] = [];
    const codeHits: { app: string; hit: Located }[] = [];
    for (const [slug, lines] of [...code].sort(([a], [b]) => byCode(a, b))) {
      const repo = bySlug.get(slug)!;
      if (repo.source) {
        sources.add(repo.source);
        continue;
      }
      const { evidence, found } = locate(slug, lines);
      for (const hit of found) codeHits.push({ app: slug, hit });
      const commented = found.length > 0 && found.every((h) => h.commented);
      usages.push({ app: slug, method: "unknown", state: commented ? "defined-only" : "unchecked", evidence: sortEvidence(evidence) });
    }
    const docHits: { app: string; hit: Located }[] = [];
    for (const [slug, lines] of [...docs].sort(([a], [b]) => byCode(a, b))) {
      const repo = bySlug.get(slug)!;
      if (repo.source) sources.add(repo.source);
      if (DOCS_SOURCES[slug]) sources.add(DOCS_SOURCES[slug]!);
      if (repo.source || code.has(slug)) continue;
      const { evidence, found } = locate(slug, lines);
      for (const hit of found) docHits.push({ app: slug, hit });
      usages.push({ app: slug, method: "unknown", state: "docs-only", evidence: sortEvidence(evidence) });
    }
    usages.sort((a, b) => byCode(a.app, b.app));

    const chosen = spelling(codeHits.length > 0 ? codeHits : docHits);
    const path = chosen?.path ?? splitKey(key).path;
    if (chosen && chosen.tie) summary.ties.push({ id, spellings: chosen.tied });
    const address = [...codeHits, ...docHits].some((h) => h.hit.address === "confirmed") ? "confirmed" : "assumed";

    const parts = (path.match(/\{\}/g) ?? []).length;
    const params = Array.from({ length: parts }, (_, i) => ({ name: i === 0 ? "id" : `id${i + 1}`, in: "path", required: true }));
    const operations = (e.method.length > 0 ? [...new Set<Method>(e.method)] : (["unknown"] as Method[]))
      .map((method) => ({ method, effect: "unknown", params, errors: [] as string[] }));

    const endpoint = {
      id, group: e.group, host, path, address, quirks: [], reviewed: false, verified: null,
      operations, usage: usages, sources: [...sources].sort(byCode),
    };
    summary.byGroup[e.group] = (summary.byGroup[e.group] ?? 0) + 1;
    writeEndpoint(join(dataDir, rel), endpoint, summary);
  }
  summary.notFetched = [...missing].sort(byCode);
  return summary;
}

const sortEvidence = (list: Evidence[]): Evidence[] =>
  list.sort((a, b) => {
    if ("file" in a !== "file" in b) return "file" in a ? -1 : 1; // files first, then web pages
    const fa = "file" in a ? a.file : a.url;
    const fb = "file" in b ? b.file : b.url;
    return byCode(fa, fb) || ("line" in a && "line" in b ? a.line - b.line : 0);
  });

const docsRs = (file: string, line: number): Evidence => ({
  url: `https://docs.rs/ekreta/0.4.5/${file.startsWith("src/") ? `src/ekreta/${file.slice(4)}` : file}.html#${line}`,
  readOn: READ_ON,
});

/** The most common spelling over the lines; then the one most apps use; then alphabetical. */
function spelling(hits: { app: string; hit: Located }[]) {
  if (hits.length === 0) return null;
  const stats = new Map<string, { lines: number; apps: Set<string> }>();
  for (const { app, hit } of hits) {
    const s = stats.get(hit.path) ?? { lines: 0, apps: new Set() };
    s.lines++;
    s.apps.add(app);
    stats.set(hit.path, s);
  }
  const ranked = [...stats].sort(([pa, a], [pb, b]) => b.lines - a.lines || b.apps.size - a.apps.size || byCode(pa, pb));
  const top = ranked[0]!;
  const tied = ranked.filter(([, s]) => s.lines === top[1].lines).map(([p]) => p);
  return { path: top[0], tie: tied.length > 1, tied: tied.sort(byCode) };
}

function writeEndpoint(file: string, endpoint: { usage: Usage[] }, summary: ImportSummary) {
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, toYaml(endpoint));
    summary.created++;
    return;
  }
  const doc = parseDocument(readFileSync(file, "utf8"));
  const listed = new Set<string>(((doc.toJS().usage ?? []) as { app: string }[]).map((u) => u.app));
  const fresh = endpoint.usage.filter((u) => !listed.has(u.app));
  if (fresh.length === 0) {
    summary.unchanged++;
    return;
  }
  const seq = doc.get("usage", true);
  const target = seq && typeof seq === "object" && "items" in seq ? (seq as { items: unknown[]; flow?: boolean }) : null;
  if (!target) throw new DataError([`${file}: usage is not a list`]);
  target.flow = false;
  for (const u of fresh) target.items.push(doc.createNode(u));
  writeFileSync(file, doc.toString({ lineWidth: 0 }));
  summary.extended++;
}

// ---- command line

const ROOT = join(import.meta.dir, "..", "..", "..");
const USAGE = "Használat: bun run collect <fetch [--only <tároló>] | import [--research <fájl>] | evidence> [--data <mappa>] [--cache <mappa>]";
const MIN_FREE_BYTES = 2e9;

function fail(lines: string[]): never {
  console.error(lines.join("\n"));
  process.exit(1);
}

function parseArgs(argv: string[]) {
  const [command, ...rest] = argv;
  const options = {
    data: join(ROOT, "data"),
    cache: join(ROOT, ".cache", "repos"),
    research: join(ROOT, ".cache", "research.json"),
    only: undefined as string | undefined,
  };
  if (!["fetch", "import", "evidence"].includes(command ?? "")) fail([USAGE]);
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    const key = arg.slice(2) as keyof typeof options;
    if (!arg.startsWith("--") || !(key in options)) fail([`Ismeretlen kapcsoló: ${arg}`, USAGE]);
    const value = rest[++i];
    if (value === undefined) fail([`Hiányzik az érték: ${arg}`, USAGE]);
    options[key] = value;
  }
  return { command: command as "fetch" | "import" | "evidence", ...options };
}

type Args = ReturnType<typeof parseArgs>;

async function runFetch(args: Args) {
  const all = loadRepos(args.data);
  const entries: RepoEntry[] = args.only === undefined ? all : all.filter((r) => r.slug === args.only);
  if (entries.length === 0) fail([`Nincs ilyen tároló: ${args.only}`]);
  const result = await fetchAll(entries, args.cache, { minFreeBytes: MIN_FREE_BYTES, log: console.log });
  console.log(`Letöltve: ${result.fetched.length}, sikertelen: ${result.failed.length}, el sem kezdve: ${result.notStarted.length}`);
  for (const f of result.failed) console.error(`Sikertelen: ${f.slug}: ${f.reason}`);
  for (const slug of result.notStarted) console.error(`Nem kezdődött el: ${slug}`);
  if (result.failed.length > 0 || result.notStarted.length > 0) process.exit(1);
}

function runImport(args: Args) {
  if (!existsSync(args.research)) fail([`Nincs kutatási fájl: ${args.research}`, USAGE]);
  const research = ResearchSchema.parse(JSON.parse(readFileSync(args.research, "utf8")));
  const s = importEndpoints(research, args.cache, args.data);
  console.log(`Új fájl: ${s.created}, bővített: ${s.extended}, változatlan: ${s.unchanged}, kihagyott: ${s.leftOut}`);
  console.log("Csoportonként:", Object.entries(s.byGroup).sort(([a], [b]) => byCode(a, b)).map(([g, n]) => `${g} ${n}`).join(", "));
  for (const t of s.ties) console.log(`Egyenlő írásmód: ${t.id}: ${t.spellings.join(" | ")}`);
  for (const r of s.refound) console.log(`Újra megtalált sor: ${r.app} ${r.id}: ${r.from} -> ${r.to}`);
  for (const u of s.unlocated) console.log(`Nem található sor: ${u.app} ${u.id}: ${u.line}`);
  for (const slug of s.notFetched) console.log(`Nincs letöltve: ${slug} (a kutatás saját sorszámai maradtak)`);
}

if (import.meta.main) {
  const args = parseArgs(process.argv.slice(2));
  try {
    if (args.command === "fetch") await runFetch(args);
    else if (args.command === "import") runImport(args);
    else {
      const { runEvidence } = await import("./evidence.ts");
      runEvidence(args);
    }
  } catch (e) {
    if (e instanceof DataError) fail([e.message]);
    throw e;
  }
}
