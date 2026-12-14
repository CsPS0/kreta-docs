import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  AppSchema, DataError, GroupSchema, isCanonicalFile, LeftOutSchema, MethodSchema, readExcludedSources,
  type Evidence, type Group, type Method, type Usage,
} from "@kreta-docs/schema";
import { Document, parse, parseDocument, visit } from "yaml";
import { z } from "zod";
import { canonical, type Candidate } from "./canonical.ts";
import { extract, extractRepo, isTestPath, type Hit } from "./extract.ts";
import { appFilesOf, excludedFilesOf, loadManual } from "./manual.ts";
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
  /** Research lines of a kept endpoint that hold nothing in the checkout: the code decides, so these only show a moved line. */
  movedLines: { app: string; id: string; line: string }[];
  notFetched: string[];
  /** Hand-added addresses that went to the left-out list instead of an endpoint. */
  manualLeftOut: string[];
};

const PREFIXES: Record<Group, string> = {
  mobile: "/ellenorzo/v3/", eadmin: "/api/v1/", "eadmin-web": "/api/bff/", "dkt-mobil": "/dktapi/mobil/",
  dkt: "/dktapi/", "dkt-web": "/dktapi/", teacher: "/naplo/", web: "/api/",
  idp: "", files: "", global: "", config: "", legacy: "",
};

/** The file name of an endpoint: the path without the group's prefix, as lowercase words. */
export function slugFor(path: string, group: Group): string {
  const prefix = PREFIXES[group];
  const has = path.toLowerCase().startsWith(prefix);
  const rest = has ? path.slice(prefix.length) : path;
  const slug = rest.replaceAll("{}", "id").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  // the same service is also written without its /api/v1 base: keep the two file names apart
  return group === "eadmin" && !has ? `root-${slug}` : slug;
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

export const CorrectionSchema = z.strictObject({
  from: z.string(),
  to: z.array(z.string()).min(1),
  reason: z.string(),
});
export type Correction = z.infer<typeof CorrectionSchema>;

/** Research addresses that were misread: where each one went. Missing file means none. */
export function loadCorrections(dataDir: string): Correction[] {
  const file = join(dataDir, "corrections.yaml");
  if (!existsSync(file)) return [];
  const result = z.array(CorrectionSchema).safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) throw new DataError(result.error.issues.map((i) => `corrections.yaml: ${i.path.join(".")}: ${i.message}`));
  return result.data;
}

const RSFILC_NAME = "jarjk_rsfilc";
const ECKRETA_PREFIX = "ekreta-0.4.5/";
const DOCS_SOURCES: Record<string, string> = {
  "kreten-desktop": "kreten-desktop-docs",
  "kreta-student-ios-app": "kreta-student-ios-docs",
};
const READ_ON = "2026-12-13";
const isMarkdown = (file: string) => /\.md$/i.test(file);

type Located = {
  file: string; line: number; commented: boolean; doc: boolean; address: Candidate["address"]; path: string;
  /** Set for an address a person added (data/manual.yaml). */
  manual?: boolean; method?: Method;
};
type Index = Map<string, Located[]>;

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

type Skip = (file: string, line: number) => boolean;

function addHit(index: Index, repo: string, hit: Hit, skip: Skip) {
  if (skip(hit.file, hit.line)) return;
  const c = canonical(hit.raw, repo);
  if (!c) return;
  const id = `${c.group} ${keyOf(c)}`;
  const list = index.get(id) ?? [];
  if (list.some((x) => x.file === hit.file && x.line === hit.line)) return;
  list.push({ file: hit.file, line: hit.line, commented: hit.commented, doc: hit.doc, address: c.address, path: c.path });
  index.set(id, list);
}

function buildIndex(dir: string, repo: string, skip: Skip, appFiles: Set<string>, excluded: Set<string>): Index {
  const index: Index = new Map();
  for (const hit of extractRepo(dir, appFiles, excluded)) addHit(index, repo, hit, skip);
  return index;
}

/** The walk skips some folders (specs, test); a line the research names there is read from its file. */
function addNamedLine(index: Index, dir: string, repo: string, file: string, line: number, skip: Skip, appFiles: Set<string>) {
  if (skip(file, line)) return; // an excluded file is not even opened
  const full = join(dir, file);
  if (!existsSync(full) || (isTestPath(file) && !appFiles.has(file))) return;
  for (const hit of extract(readFileSync(full, "utf8"), file)) if (hit.line === line) addHit(index, repo, hit, skip);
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

/** The slugs of the apps whose file says status "retired"; no apps folder means none. A broken file is an error. */
function readRetired(dataDir: string): Set<string> {
  const dir = join(dataDir, "apps");
  if (!existsSync(dir)) return new Set();
  const retired = new Set<string>();
  const problems: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".yaml")).sort()) {
    let raw: unknown;
    try {
      raw = parse(readFileSync(join(dir, name), "utf8"));
    } catch (e) {
      problems.push(`apps/${name}: (file): ${(e as Error).message.split("\n")[0]}`);
      continue;
    }
    const result = AppSchema.safeParse(raw);
    if (!result.success) problems.push(...result.error.issues.map((i) => `apps/${name}: ${i.path.join(".") || "(file)"}: ${i.message}`));
    else if (result.data.status === "retired") retired.add(name.slice(0, -".yaml".length));
  }
  if (problems.length > 0) throw new DataError(problems);
  return retired;
}

type Candidate2 = {
  key: string;
  group: Group;
  id: string;
  rel: string;
  hits: Map<string, Located[]>; // app slug -> hits
  quirks: Set<string>;
};

/** Refuses to write over a data folder in which someone has already described an endpoint. */
export function assertNoHandWrittenText(dataDir: string): void {
  const described: string[] = [];
  const root = join(dataDir, "endpoints");
  if (existsSync(root)) {
    for (const group of readdirSync(root, { withFileTypes: true })) {
      if (!group.isDirectory()) continue;
      for (const f of readdirSync(join(root, group.name)).filter((n) => n.endsWith(".yaml")).sort()) {
        let doc: { title?: unknown } | null;
        try {
          doc = parse(readFileSync(join(root, group.name, f), "utf8")) as { title?: unknown } | null;
        } catch (e) {
          throw new DataError([`endpoints/${group.name}/${f}: (file): ${(e as Error).message.split("\n")[0]}`]);
        }
        if (typeof doc?.title === "string" && doc.title.trim() !== "") described.push(`${group.name}/${f}`);
      }
    }
  }
  if (described.length === 0) return;
  throw new DataError([
    `${described.length} végpontnak már van kézzel írt címe (például ${described.slice(0, 3).join(", ")}): az import nem ír a ${dataDir} mappába.`,
    "Használd az --out <mappa> kapcsolót másik mappához, vagy a --force kapcsolót, ha biztosan ide akarsz írni.",
  ]);
}

/**
 * Endpoints and usages come from the addresses the extractor finds in every checkout.
 * The research adds the nzx source, the known methods, and the entries only docs or nzx know.
 */
export function importEndpoints(
  research: Research, repoDir: string, dataDir: string, options: { out?: string; force?: boolean } = {},
): ImportSummary {
  const outDir = options.out ?? dataDir;
  if ((options.out === undefined || resolve(options.out) === resolve(dataDir)) && !options.force) assertNoHandWrittenText(dataDir);
  const repos = loadRepos(dataDir);
  const bySlug = new Map(repos.map((r) => [r.slug, r]));
  const slugOf = new Map(repos.map((r) => [r.repo.replace("/", "_"), r.slug]));
  const leftOut = readLeftOut(dataDir);
  const corrections = loadCorrections(dataDir);
  const manual = loadManual(dataDir);
  const excluded = readExcludedSources(dataDir);
  const excludedOf = (slug: string) => excludedFilesOf(excluded, slug);
  for (const x of excluded) if (!bySlug.has(x.app)) throw new DataError([`excluded-sources.yaml: unknown app "${x.app}"`]);
  const retired = readRetired(dataDir);
  const ignored = new Set(manual.ignore.map((i) => `${i.app}\0${i.file}\0${i.line}`));
  const mocks = new Set(manual.ignoreFiles.map((f) => `${f.app}\0${f.file}`));
  const docs = new Set(manual.docFiles.map((f) => `${f.app}\0${f.file}`));
  const isText = (slug: string, file: string) => isMarkdown(file) || docs.has(`${slug}\0${file}`);
  const skipFor = (slug: string): Skip => (file, line) =>
    ignored.has(`${slug}\0${file}\0${line}`) || mocks.has(`${slug}\0${file}`) || excludedOf(slug).has(file.toLowerCase());
  for (const a of manual.add) if (!bySlug.has(a.app)) throw new DataError([`manual.yaml: unknown app "${a.app}"`]);
  for (const f of [...manual.ignoreFiles, ...manual.docFiles, ...manual.appFiles]) if (!bySlug.has(f.app)) throw new DataError([`manual.yaml: unknown app "${f.app}"`]);
  for (const i of manual.ignore) if (!bySlug.has(i.app)) throw new DataError([`manual.yaml: unknown app "${i.app}"`]);

  const summary: ImportSummary = {
    created: 0, extended: 0, unchanged: 0, leftOut: 0, byGroup: {}, ties: [], movedLines: [], notFetched: [], manualLeftOut: [],
  };

  // research lines per app: the names of the research become app slugs
  const researchLines = (e: ResearchEndpoint, kind: "code" | "docs") => {
    const out = new Map<string, string[]>();
    for (const [name, lines] of Object.entries(e[kind])) {
      const add = (slug: string, line: string) => out.set(slug, [...(out.get(slug) ?? []), line]);
      if (name === RSFILC_NAME) {
        for (const line of lines) line.startsWith(ECKRETA_PREFIX) ? add("ekreta-rs", line) : add("rsfilc", line);
        continue;
      }
      const slug = slugOf.get(name);
      if (!slug) throw new DataError([`the research names a repository that is not in repos.yaml: ${name}`]);
      out.set(slug, lines);
    }
    return out;
  };
  const fileLine = (slug: string, line: string): [string, number] => {
    const [file, n] = parseLine(slug === "ekreta-rs" && line.startsWith(ECKRETA_PREFIX) ? line.slice(ECKRETA_PREFIX.length) : line);
    if (!isCanonicalFile(file)) throw new DataError([`the research names a non-canonical file path: ${slug} line ${n}`]);
    return [file, n];
  };
  for (const e of Object.values(research.endpoints)) {
    researchLines(e, "code");
    researchLines(e, "docs");
  }

  // 1. every address in every checkout
  const indexes = new Map<string, Index>();
  const missing = new Set<string>();
  for (const repo of repos) {
    const dir = join(repoDir, repo.slug);
    if (!existsSync(dir)) continue;
    indexes.set(repo.slug, buildIndex(dir, repo.repo, skipFor(repo.slug), appFilesOf(manual, repo.slug), excludedOf(repo.slug)));
  }
  for (const e of Object.values(research.endpoints)) {
    for (const kind of ["code", "docs"] as const) {
      for (const [slug, lines] of researchLines(e, kind)) {
        const index = indexes.get(slug);
        if (!index) continue;
        for (const line of lines.filter((l) => l !== "")) {
          const [file, n] = fileLine(slug, line);
          addNamedLine(index, join(repoDir, slug), bySlug.get(slug)!.repo, file, n, skipFor(slug), appFilesOf(manual, slug));
        }
      }
    }
  }

  // 2. candidates
  const candidates = new Map<string, Candidate2>();
  const candidate = (group: Group, key: string): Candidate2 => {
    const gk = `${group} ${key}`;
    let c = candidates.get(gk);
    if (!c) {
      const slug = slugFor(splitKey(key).path, group);
      c = { key, group, id: `${group}/${slug}`, rel: join("endpoints", group, `${slug}.yaml`), hits: new Map(), quirks: new Set() };
      candidates.set(gk, c);
    }
    return c;
  };
  const skipped = new Set<string>();
  const redirected: { slug: string; hits: Located[]; to: string; key: string }[] = [];
  for (const [slug, index] of [...indexes].sort(([a], [b]) => byCode(a, b))) {
    for (const [gk, hits] of index) {
      const at = gk.indexOf(" ");
      const key = gk.slice(at + 1);
      if (leftOut.has(key)) {
        skipped.add(key);
        continue;
      }
      const target = corrections.find((x) => x.from.toLowerCase() === key && x.to.length === 1);
      if (target) redirected.push({ slug, hits, to: target.to[0]!, key });
      else candidate(gk.slice(0, at) as Group, key).hits.set(slug, hits);
    }
  }
  for (const a of manual.add) {
    const key = `${a.host === "school" ? "{school}" : a.host}${a.path}`.toLowerCase();
    if (leftOut.has(key)) {
      skipped.add(key);
      summary.manualLeftOut.push(`${a.app} ${a.file}:${a.line} ${key}`);
      continue;
    }
    const c = candidate(a.group, key);
    if (a.quirk) c.quirks.add(a.quirk);
    const list = c.hits.get(a.app) ?? [];
    const here = list.find((h) => h.file === a.file && h.line === a.line);
    if (here) Object.assign(here, { manual: true, method: a.method, address: "confirmed", commented: a.commented === true });
    else list.push({ file: a.file, line: a.line, commented: a.commented === true, doc: false, address: "confirmed", path: a.path, manual: true, method: a.method });
    c.hits.set(a.app, list);
  }
  const foundKeys = new Set([...candidates.values()].map((c) => c.key));
  const fixed = new Map(corrections.map((c) => [c.from.toLowerCase(), c]));
  for (const [key, e] of Object.entries(research.endpoints)) {
    const lower = key.toLowerCase();
    if (leftOut.has(lower)) {
      skipped.add(lower);
      continue;
    }
    if (foundKeys.has(lower) || fixed.has(lower)) continue;
    candidate(e.group, lower); // known only from docs or nzx
    foundKeys.add(lower);
  }
  for (const r of redirected) {
    const target = [...candidates.values()].find((c) => c.id === r.to);
    if (!target) throw new DataError([`corrections.yaml: ${r.key} is corrected to ${r.to}, which nothing else makes`]);
    target.hits.set(r.slug, [...(target.hits.get(r.slug) ?? []), ...r.hits]);
  }
  summary.leftOut = skipped.size;
  const ids = new Map<string, string>();
  const clashes: string[] = [];
  for (const c of candidates.values()) {
    const other = ids.get(c.id);
    if (other !== undefined) clashes.push(`${c.id}: ${other} and ${c.key} give the same file name`);
    ids.set(c.id, c.key);
    if (c.id.endsWith("/")) clashes.push(`${c.key}: the path leaves nothing for a file name`);
  }
  if (clashes.length > 0) throw new DataError(clashes);

  // the research entries of a candidate: its own, and those corrected to it alone
  const entriesOf = (c: Candidate2): ResearchEndpoint[] => {
    const own = Object.entries(research.endpoints).filter(([k]) => k.toLowerCase() === c.key).map(([, e]) => e);
    const moved = corrections
      .filter((x) => x.to.length === 1 && x.to[0] === c.id)
      .flatMap((x) => Object.entries(research.endpoints).filter(([k]) => k.toLowerCase() === x.from.toLowerCase()).map(([, e]) => e));
    return [...own, ...moved];
  };

  for (const c of [...candidates.values()].sort((a, b) => byCode(a.id, b.id))) {
    const entries = entriesOf(c);
    const sources = new Set<string>();
    if (entries.some((e) => e.nzx)) sources.add("nzx");
    const usages: Usage[] = [];
    const counted: { app: string; hit: Located }[] = [];

    for (const [slug, hits] of [...c.hits].sort(([a], [b]) => byCode(a, b))) {
      const repo = bySlug.get(slug)!;
      if (repo.source) {
        sources.add(repo.source);
        continue;
      }
      if (DOCS_SOURCES[slug] && hits.some((h) => isText(slug, h.file))) sources.add(DOCS_SOURCES[slug]!);
      for (const hit of hits) counted.push({ app: slug, hit });
      const code = hits.filter((h) => !isText(slug, h.file));
      const text = hits.filter((h) => isText(slug, h.file));
      const live = code.some((h) => !h.commented);
      let state: Usage["state"];
      let lines: Located[];
      if (live) [state, lines] = ["unchecked", code];
      else if (code.some((h) => !h.doc)) [state, lines] = ["defined-only", code];
      else [state, lines] = ["docs-only", [...code, ...text]];
      const known = [...new Set(code.map((h) => h.method).filter((m): m is Method => m !== undefined && m !== "unknown"))];
      usages.push({
        app: slug, method: known.length === 1 ? known[0]! : "unknown", state,
        evidence: sortEvidence(lines.map((h) => ({ file: h.file, line: h.line }))),
      });
    }

    // what the research knows about repositories that are not checked out, and the ekreta crate's docs
    for (const e of entries) {
      for (const kind of ["code", "docs"] as const) {
        for (const [slug, lines] of researchLines(e, kind)) {
          const repo = bySlug.get(slug)!;
          const index = indexes.get(slug);
          if (index) {
            for (const line of lines.filter((l) => l !== "")) {
              const [file, n] = fileLine(slug, line);
              const here = [...index.values()].some((l) => l.some((h) => h.file === file && h.line === n));
              if (!here && e === entries[0] && slug !== "ekreta-rs") summary.movedLines.push({ app: slug, id: c.id, line: `${file}:${n}` });
            }
          }
          if (usages.some((u) => u.app === slug)) continue;
          if (repo.source) {
            sources.add(repo.source);
            continue;
          }
          if (DOCS_SOURCES[slug] && kind === "docs") sources.add(DOCS_SOURCES[slug]!);
          if (index && slug !== "ekreta-rs") continue; // checked out, and the code shows nothing of it
          if (!index) missing.add(slug);
          const evidence = lines.filter((l) => l !== "").flatMap((l): Evidence[] => {
            const [file, n] = fileLine(slug, l);
            if (excludedOf(slug).has(file.toLowerCase())) return [];
            return [slug === "ekreta-rs" ? docsRs(file, n) : { file, line: n }];
          });
          if (evidence.length === 0 && lines.some((l) => l !== "")) continue; // every line was in an excluded file
          usages.push({ app: slug, method: "unknown", state: kind === "code" ? "unchecked" : "docs-only", evidence: sortEvidence(evidence) });
        }
      }
    }
    usages.sort((a, b) => byCode(a.app, b.app));

    // the spelling comes from apps that are not retired; if every app is, all of them count
    const voters = counted.some((x) => !retired.has(x.app)) ? counted.filter((x) => !retired.has(x.app)) : counted;
    const found = voters.filter((x) => !x.hit.manual);
    const forSpelling = found.some((x) => !isText(x.app, x.hit.file)) ? found.filter((x) => !isText(x.app, x.hit.file)) : found.length > 0 ? found : voters;
    const chosen = spelling(forSpelling);
    const path = chosen?.path ?? splitKey(c.key).path;
    if (chosen?.tie) summary.ties.push({ id: c.id, spellings: chosen.tied });
    const address = counted.some((x) => x.hit.address === "confirmed") ? "confirmed" : "assumed";

    const pathParams = Array.from({ length: (path.match(/\{\}/g) ?? []).length }, (_, i) => i === 0 ? "id" : `id${i + 1}`);
    const added = counted.map((x) => x.hit.method).filter((m): m is Method => m !== undefined && m !== "unknown");
    const methods = [...new Set<Method>([...entries.flatMap((e) => e.method), ...added])].filter((m) => m !== "unknown");
    const operations = (methods.length > 0 ? methods : (["unknown"] as Method[])).map((method) => ({
      method, effect: "unknown",
      params: pathParams.map((name) => ({ name, in: "path", required: true })),
      errors: [] as string[],
    }));

    const endpoint = {
      id: c.id, group: c.group, host: splitKey(c.key).host, path, address, quirks: [...c.quirks].sort(byCode), reviewed: false, verified: null,
      operations, usage: usages, sources: [...sources].sort(byCode),
    };
    summary.byGroup[c.group] = (summary.byGroup[c.group] ?? 0) + 1;
    writeEndpoint(join(outDir, c.rel), endpoint, summary);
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
const USAGE = "Használat: bun run collect <fetch [--only <tároló>] | import [--research <fájl>] [--out <mappa>] [--force] | evidence [--group <csoport>] | report [--only <tároló>]> [--data <mappa>] [--cache <mappa>]";

/** The folder that holds repos/ (and research.json): KRETA_DOCS_CACHE, or .cache in the repository. */
export const cacheRoot = (env: Record<string, string | undefined> = process.env): string =>
  env.KRETA_DOCS_CACHE?.trim() ? env.KRETA_DOCS_CACHE : join(ROOT, ".cache");
const MIN_FREE_BYTES = 2e9;

function fail(lines: string[]): never {
  console.error(lines.join("\n"));
  process.exit(1);
}

export class UsageError extends Error {}

const ONLY_FOR: Record<string, string[]> = { only: ["fetch", "report"], research: ["import"], out: ["import"], force: ["import"], group: ["evidence"] };

export function parseArgs(argv: string[]) {
  const [command, ...rest] = argv;
  const options = {
    data: join(ROOT, "data"),
    cache: join(cacheRoot(), "repos"),
    newest: join(cacheRoot(), "newest"),
    research: join(cacheRoot(), "research.json"),
    only: undefined as string | undefined,
    out: undefined as string | undefined,
    group: undefined as string | undefined,
  };
  let force = false;
  if (!["fetch", "import", "evidence", "report"].includes(command ?? "")) throw new UsageError(USAGE);
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    const name = arg.slice(2);
    if (!arg.startsWith("--") || !(name in options || name === "force")) throw new UsageError(`Ismeretlen kapcsoló: ${arg}\n${USAGE}`);
    if (ONLY_FOR[name] && !ONLY_FOR[name]!.includes(command!)) throw new UsageError(`A ${arg} kapcsoló nem használható a(z) ${command} parancsnál.\n${USAGE}`);
    if (name === "force") {
      force = true;
      continue;
    }
    const value = rest[++i];
    if (value === undefined) throw new UsageError(`Hiányzik az érték: ${arg}\n${USAGE}`);
    options[name as keyof typeof options] = value;
  }
  if (options.group !== undefined && !GroupSchema.safeParse(options.group).success)
    throw new UsageError(`Ismeretlen csoport: ${options.group}\nCsoportok: ${GroupSchema.options.join(", ")}\n${USAGE}`);
  return { command: command as "fetch" | "import" | "evidence" | "report", ...options, force };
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
  const s = importEndpoints(research, args.cache, args.data, { out: args.out, force: args.force });
  console.log(`Új fájl: ${s.created}, bővített: ${s.extended}, változatlan: ${s.unchanged}, kihagyott: ${s.leftOut}`);
  console.log("Csoportonként:", Object.entries(s.byGroup).sort(([a], [b]) => byCode(a, b)).map(([g, n]) => `${g} ${n}`).join(", "));
  for (const t of s.ties) console.log(`Egyenlő írásmód: ${t.id}: ${t.spellings.join(" | ")}`);
  for (const m of s.movedLines) console.log(`A kutatás sora már nem tartalmazza: ${m.app} ${m.id}: ${m.line}`);
  for (const slug of s.notFetched) console.log(`Nincs letöltve: ${slug} (a kutatás saját sorszámai maradtak)`);
}

if (import.meta.main) {
  let args: Args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    if (e instanceof UsageError) fail([e.message]);
    throw e;
  }
  try {
    if (args.command === "fetch") await runFetch(args);
    else if (args.command === "import") runImport(args);
    else if (args.command === "report") {
      const { runReport } = await import("./report.ts");
      await runReport(args);
    } else {
      const { runEvidence } = await import("./evidence.ts");
      runEvidence({ ...args, group: args.group as Group | undefined });
    }
  } catch (e) {
    if (e instanceof DataError) fail([e.message]);
    throw e;
  }
}
