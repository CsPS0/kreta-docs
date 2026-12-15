import { checkHistory, HISTORY_FILE } from "./check-history.ts";
import { excludedKey, type Dataset, type Endpoint, type FieldList, type Group, type Why } from "./types.ts";
import { dayInHungary } from "./values.ts";

export type Problem = { file: string; message: string };

const BUILTIN_TYPES = new Set(["string", "integer", "number", "boolean", "datetime", "unknown"]);
const ISO_8601 = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;
const TYPE_GRAMMAR = /^([^[\]?\s]+)(\[\])?(\?)?$/;

const blank = (s: string | undefined) => !s || s.trim() === "";
const fileOf = (e: Endpoint) => `endpoints/${e.id}.yaml`;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const normalizedPath = (p: string) => p.toLowerCase().replace(/\{[^}]*\}/g, "{}");

const ARROWS_AND_MARKS = /[\u00A9\u00AE\u2122\u2190-\u21FF]/u;
const PICTOGRAPH = /\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\uFE0F\u20E3]/gu;
function hasEmoji(text: string): boolean {
  return (text.match(PICTOGRAPH) ?? []).some((m) => !ARROWS_AND_MARKS.test(m));
}

function forEachText(value: unknown, path: string, visit: (text: string, path: string) => void) {
  if (typeof value === "string") visit(value, path);
  else if (Array.isArray(value)) value.forEach((v, i) => forEachText(v, `${path}[${i}]`, visit));
  else if (isObject(value))
    for (const [k, v] of Object.entries(value)) forEachText(v, path ? `${path}.${k}` : k, visit);
}

type ParsedType = { base: string; list: boolean; optional: boolean };
function parseType(type: string): ParsedType | undefined {
  const m = TYPE_GRAMMAR.exec(type);
  return m ? { base: m[1]!, list: !!m[2], optional: !!m[3] } : undefined;
}

/** One way an answer differs from its field list. It names the place and the expected type, never the value. */
/** `field` is the raw name of an extra field, so a reader can split `path` without guessing at dots in it. */
export type AnswerFinding = { path: string; kind: "missing" | "extra" | "type"; expected?: string; field?: string };
type Found = AnswerFinding & { message: string };

function checkSample(
  value: unknown, list: FieldList, lists: Map<string, FieldList>, path: string, out: Found[],
) {
  if (!isObject(value)) {
    out.push({ path, kind: "type", expected: list.name, message: `${path}: expected an object for field list "${list.name}"` });
    return;
  }
  const known = new Set(list.fields.map((f) => f.name));
  for (const key of Object.keys(value))
    if (!known.has(key)) out.push({ path: `${path}.${key}`, kind: "extra", field: key, message: `${path}.${key}: not a field of "${list.name}"` });

  for (const field of list.fields) {
    const here = `${path}.${field.name}`;
    const type = parseType(field.type);
    if (!type) continue; // reported by the type check
    const v = value[field.name];
    if (v === undefined || v === null) {
      if (!type.optional && !(v === null && type.base === "unknown" && !type.list))
        out.push({ path: here, kind: "missing", expected: field.type, message: `${here}: missing, but type "${field.type}" is not optional` });
      continue;
    }
    if (type.list) {
      if (!Array.isArray(v)) {
        out.push({ path: here, kind: "type", expected: field.type, message: `${here}: expected a list for type "${field.type}"` });
        continue;
      }
      v.forEach((item, i) => checkValue(item, type.base, field.type, lists, `${here}[${i}]`, out));
    } else {
      checkValue(v, type.base, field.type, lists, here, out);
    }
  }
}

function checkValue(
  v: unknown, base: string, typeText: string, lists: Map<string, FieldList>, path: string, out: Found[],
) {
  const wrong = (what: string) => out.push({ path, kind: "type", expected: typeText, message: `${path}: expected ${what} for type "${typeText}"` });
  switch (base) {
    case "unknown": return;
    case "string": if (typeof v !== "string") wrong("a string"); return;
    case "integer": if (!Number.isInteger(v)) wrong("an integer"); return;
    case "number": if (typeof v !== "number" || !Number.isFinite(v)) wrong("a number"); return;
    case "boolean": if (typeof v !== "boolean") wrong("a boolean"); return;
    case "datetime": if (typeof v !== "string" || !ISO_8601.test(v)) wrong("an ISO 8601 string"); return;
  }
  const inner = lists.get(base);
  if (inner) checkSample(v, inner, lists, path, out);
}

function findAnswer(value: unknown, type: string, ds: Dataset): Found[] {
  const parsed = parseType(type);
  if (!parsed) return [{ path: "$", kind: "type", expected: type, message: `type "${type}" cannot be parsed` }];
  const lists = new Map(ds.fields.map((f) => [f.name, f]));
  if (!BUILTIN_TYPES.has(parsed.base) && !lists.has(parsed.base)) {
    return [{ path: "$", kind: "type", expected: type, message: `unknown field list "${parsed.base}"` }];
  }
  const out: Found[] = [];
  if (value === undefined || value === null) {
    if (!parsed.optional && !(value === null && parsed.base === "unknown" && !parsed.list)) {
      out.push({ path: "$", kind: "missing", expected: type, message: `$: missing, but type "${type}" is not optional` });
    }
    return out;
  }
  if (parsed.list) {
    if (!Array.isArray(value)) {
      out.push({ path: "$", kind: "type", expected: type, message: `$: expected a list for type "${type}"` });
      return out;
    }
    value.forEach((item, i) => checkValue(item, parsed.base, type, lists, `$[${i}]`, out));
    return out;
  }
  checkValue(value, parsed.base, type, lists, "$", out);
  return out;
}

/** Validates a response value against a field list or primitive type expression (e.g. "MobilErtekeles[]"). */
export const checkAnswer = (value: unknown, type: string, ds: Dataset): string[] => findAnswer(value, type, ds).map((f) => f.message);

/** The same check as checkAnswer, as data: path, kind and expected type, sorted by path. */
export const answerFindings = (value: unknown, type: string, ds: Dataset): AnswerFinding[] =>
  findAnswer(value, type, ds)
    .map(({ message: _, ...finding }) => finding)
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

function checkFieldLists(ds: Dataset): Problem[] {
  const problems: Problem[] = [];
  const lists = new Map(ds.fields.map((f) => [f.name, f]));
  for (const list of ds.fields) {
    const out: string[] = [];
    const found: Found[] = [];
    for (const field of list.fields) {
      const type = parseType(field.type);
      const at = `${list.name}.${field.name}`;
      if (!type) out.push(`${at}: type "${field.type}" cannot be parsed`);
      else if (!BUILTIN_TYPES.has(type.base) && !lists.has(type.base))
        out.push(`${at}: type "${field.type}" names an unknown field list "${type.base}"`);
    }
    checkSample(list.sample, list, lists, `${list.name}.sample`, found);
    out.push(...found.map((f) => f.message));
    const file = ds.fieldFiles?.[list.name] ?? "fields";
    problems.push(...out.map((message) => ({ file, message })));
  }
  return problems;
}

function checkWhy(why: Why | undefined, hasEvidence: boolean, at: string, file: string): Problem[] {
  if (!why || why.origin !== "author" || !blank(why.link) || hasEvidence) return [];
  return [{ file, message: `${at}: why.origin is "author" but there is no link${at === "why" ? "" : " or evidence"}` }];
}

const decoded = (text: string): string => {
  try {
    return decodeURIComponent(text).toLowerCase();
  } catch {
    return text.toLowerCase();
  }
};

/** Evidence and manual entries in an excluded file, and every text that links to one (the repository and the path in it). */
function checkExcluded(ds: Dataset, apps: Set<string>, targets: [string, unknown][]): Problem[] {
  const problems: Problem[] = [];
  const excluded = new Set(ds.excluded.map((x) => excludedKey(x.app, x.file)));
  ds.excluded.forEach((x, i) => {
    if (!apps.has(x.app)) problems.push({ file: "excluded-sources.yaml", message: `excluded[${i}]: unknown app "${x.app}"` });
  });
  for (const e of ds.endpoints)
    e.usage.forEach((u, i) =>
      u.evidence.forEach((ev, j) => {
        if ("file" in ev && excluded.has(excludedKey(u.app, ev.file)))
          problems.push({ file: fileOf(e), message: `usage[${i}] (${u.app}): evidence[${j}] points to an excluded source` });
      }));
  for (const m of ds.manualFiles)
    if (excluded.has(excludedKey(m.app, m.file)))
      problems.push({ file: "manual.yaml", message: `${m.where} (${m.app}): points to an excluded source` });

  const needles = ds.excluded.map((x) => {
    const repo = ds.apps.find((a) => a.slug === x.app)?.repo.toLowerCase();
    const file = x.file.toLowerCase();
    // the ekreta crate's source is shown by docs.rs, without the repository's name
    return { app: x.app, test: (t: string) => (repo !== undefined && t.includes(repo) && t.includes(file)) || (x.app === "ekreta-rs" && t.includes("docs.rs/") && t.includes(file.replace(/^src\//, ""))) };
  });
  for (const [file, value] of targets)
    forEachText(value, "", (text, path) => {
      const t = decoded(text);
      for (const n of needles) if (n.test(t)) problems.push({ file, message: `${path}: links to an excluded source of ${n.app}` });
    });
  return problems;
}

export function checkDataset(ds: Dataset, today = dayInHungary()): Problem[] {
  const problems: Problem[] = [];
  const apps = new Set(ds.apps.map((a) => a.slug));
  const sources = new Set(ds.sources.map((s) => s.slug));
  const lists = new Set(ds.fields.map((f) => f.name));

  for (const e of ds.endpoints) {
    const file = fileOf(e);
    const add = (message: string) => problems.push({ file, message });

    const methodOf = new Map<string, number>();
    e.usage.forEach((u, i) => {
      if (!apps.has(u.app)) add(`usage[${i}]: unknown app "${u.app}"`);
      const key = `${u.app}\0${u.method}`;
      const first = methodOf.get(key);
      if (first !== undefined) add(`usage[${i}] (${u.app}): method ${u.method} is already in usage[${first}]`);
      else methodOf.set(key, i);
      if (u.method !== "unknown" && e.operations.length > 0 && !e.operations.some((o) => o.method === u.method))
        add(`usage[${i}] (${u.app}): method ${u.method} is not an operation of this endpoint`);
      problems.push(...checkWhy(u.why, u.evidence.length > 0, `usage[${i}]`, file));
    });
    for (const s of e.sources) if (!sources.has(s)) add(`sources: unknown source "${s}"`);
    problems.push(...checkWhy(e.why, false, "why", file));

    const seen = new Set<string>();
    e.operations.forEach((op, i) => {
      if (op.response !== undefined) {
        const name = op.response.endsWith("[]") ? op.response.slice(0, -2) : op.response;
        if (!lists.has(name)) add(`operations[${i}]: unknown field list "${op.response}"`);
      }
      if (seen.has(op.method)) add(`operations[${i}]: method ${op.method} appears more than once`);
      seen.add(op.method);
    });
  }

  for (const { slug, login, loginWays } of ds.apps) {
    const add = (message: string) => problems.push({ file: `apps/${slug}.yaml`, message });
    if (login !== undefined && !loginWays?.length) add("login: loginWays must name at least one way");
    if (login === undefined && loginWays !== undefined) add("loginWays: the login text is missing");
    if (new Set(loginWays).size < (loginWays?.length ?? 0)) add("loginWays: a way is named twice");
  }

  const byPath = new Map<string, Endpoint[]>();
  for (const e of ds.endpoints) {
    const key = normalizedPath(e.path);
    byPath.set(key, [...(byPath.get(key) ?? []), e]);
  }
  for (const group of byPath.values()) {
    const [first, ...rest] = group;
    for (const e of rest) {
      const message = e.host.toLowerCase() === first!.host.toLowerCase()
        ? `same host and path as ${first!.id}`
        : `same path as ${first!.id} on another host ("${first!.host}" and "${e.host}")`;
      problems.push({ file: fileOf(e), message });
    }
  }

  problems.push(...checkFieldLists(ds));
  problems.push(...checkHistory(ds, today));

  const targets: [string, unknown][] = [
    ...ds.endpoints.map((e): [string, unknown] => [fileOf(e), e]),
    ...ds.apps.map((a): [string, unknown] => [`apps/${a.slug}.yaml`, a]),
    ["sources.yaml", ds.sources],
    ...ds.fields.map((l): [string, unknown] => [ds.fieldFiles?.[l.name] ?? "fields", l]),
    ["left-out.yaml", ds.leftOut],
    [HISTORY_FILE, ds.history ?? []],
  ];
  for (const [file, value] of targets)
    forEachText(value, "", (text, path) => {
      if (hasEmoji(text)) problems.push({ file, message: `${path || "(value)"}: contains an emoji` });
    });
  problems.push(...checkExcluded(ds, apps, targets));

  return problems;
}

const RELAXED_GROUPS = new Set<Group>(["dkt", "dkt-mobil", "dkt-web", "teacher", "web", "global", "config", "legacy"]);

/** The problems of each endpoint of the group, in order; an endpoint with none has an empty list. */
export function checkCompleteByEndpoint(ds: Dataset, group: Group): { id: string; problems: Problem[] }[] {
  const strict = !RELAXED_GROUPS.has(group);
  return ds.endpoints.filter((x) => x.group === group).map((e) => {
    const problems: Problem[] = [];
    const add = (message: string) => problems.push({ file: fileOf(e), message });

    if (blank(e.title)) add("title is missing");
    if (blank(e.summary)) add("summary is missing");
    if (!e.why || blank(e.why.text)) add("why is missing");
    if (e.address === "assumed" && blank(e.addressNote))
      add("address is assumed and addressNote does not explain it");

    const anyChecked = e.usage.some((u) => u.state !== "unchecked");
    if (!strict && e.usage.length === 0 && e.sources.length === 0) add("no usage and no source");
    e.usage.forEach((u, i) => {
      if (u.state === "unchecked" && (strict || !anyChecked)) add(`usage[${i}] (${u.app}): state is unchecked`);
      if (u.state === "called" && blank(u.how)) add(`usage[${i}] (${u.app}): called but has no how`);
    });

    if (e.operations.length === 0) add("no operations: even an unknown method needs one operation");
    e.operations.forEach((op, i) => {
      const at = `operations[${i}] (${op.method})`;
      if ((op.method === "unknown" || op.effect === "unknown") && blank(op.responseNote))
        add(`${at}: method or effect is unknown and responseNote does not explain it`);
      if (op.response === undefined && blank(op.responseNote))
        add(`${at}: has neither response nor responseNote`);
    });
    return { id: e.id, problems };
  });
}

export const checkComplete = (ds: Dataset, group: Group): Problem[] =>
  checkCompleteByEndpoint(ds, group).flatMap((r) => r.problems);
