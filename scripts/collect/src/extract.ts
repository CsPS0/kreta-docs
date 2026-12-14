import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** `commented` is true inside any comment; `doc` is true when that comment is a documentation comment (text about the code). */
export type Hit = { raw: string; file: string; line: number; commented: boolean; doc: boolean };

const TAIL = String.raw`[^\s"'` + "`" + String.raw`<>\\)`;
const ADDRESS = new RegExp(
  [
    String.raw`https?://[a-z0-9.\-{}$<>_\[\]]*e-?kreta\.hu${TAIL}]*`,
    String.raw`https?://kretamobile\.blob${TAIL}]*`,
    String.raw`/?(?:ellenorzo|naplo|mapi|dktapi|lep)/(?:api/)?(?:v\d|intezmenyek)${TAIL},]*`,
    String.raw`/?api/v\d/${TAIL},]+`,
    String.raw`/?intezmenyek/[A-Za-z]${TAIL},]*`,
    String.raw`/?sajat/[A-Za-z]${TAIL},]*`,
    String.raw`/?(?:v\d/)?(?:dokumentumok|ideiglenesfajlok|kommunikacio|adatszotarak)/?${TAIL},]*`,
    String.raw`/?(?:api/(?:[A-Za-z]+Api)|Orarend|Intezmeny|Tanulo[A-Za-z]*|Layout|Home|Adminisztracio|Hianyzas[A-Za-z]*|Ertekeles[A-Za-z]*)/[A-Z][A-Za-z/]+${TAIL},]*`,
    String.raw`/?connect/(?:token|authorize|revocation|userinfo)${TAIL},]*`,
    String.raw`/?nonce\b`,
  ].join("|"),
  "gi",
);

const MAX_LINE = 3000;
const MAX_FILE = 900_000;

const EXTENSIONS = [
  ".dart", ".js", ".ts", ".tsx", ".jsx", ".mjs", ".cjs", ".py", ".rs", ".go", ".kt", ".java", ".swift",
  ".cs", ".php", ".vue", ".svelte", ".html", ".cshtml", ".qml", ".md", ".MD", ".yaml", ".json", ".rb",
  ".sh", ".c", ".cpp", ".h",
];

const SKIP_DIRS = new Set([
  ".git", "node_modules", "build", "dist", ".next", "target", "pods", ".dart_tool", "vendor", "ios-build",
  "test", "tests", "__tests__", "spec", "specs", "fixtures",
]);
/** Test files: test_x.py, tests_x.py, x_test.go, x.test.ts, x.spec.ts (any case), and LoginAttemptTests.swift, FooTest.java. */
const TEST_FILE = /(_test\.|\.test\.|\.spec\.|^tests?[_.-])/i;
const TEST_CLASS_FILE = /[a-z0-9]Tests?\.[a-z0-9]+$/;

const CHECK_BEFORE = /(\.(includes|contains|startsWith|endsWith|hasPrefix|hasSuffix|indexOf|test|match|matches|find)\(\s*|\b(contains|hasPrefix|startswith|endswith)\(\s*|refererPath\s*:\s*|referer["'\]\s]*(=>|:|=|,|\()\s*)$/i;
const REGEX_BEFORE = /\b(RegExp|Regex)\b[^]*$|\bre\.(compile|match|search|findall|sub)\(/;
const HEADER_AFTER = /^["'`)]*\s*,\s*forHTTPHeaderField:\s*["']Referer["']/i;

/**
 * An address that is only checked or described, never requested: the argument of includes()/contains(),
 * a regular expression, a Referer header value, a refererPath value.
 */
function isCheck(line: string, start: number, end: number): boolean {
  const before = line.slice(0, start).replace(/[rRfF$]?["'`]+$/, "");
  return CHECK_BEFORE.test(before) || REGEX_BEFORE.test(before) || HEADER_AFTER.test(line.slice(end));
}

const TEST_DIRS = new Set(["test", "tests", "__tests__", "fixtures"]);

/** A path that holds a test: a test folder or a test file, also integration_tests.rs. Other x_tests.rs files are real modules (announced_tests.rs). */
export function isTestPath(file: string): boolean {
  const parts = file.split("/");
  const name = parts[parts.length - 1]!;
  return parts.slice(0, -1).some((d) => TEST_DIRS.has(d.toLowerCase())) || TEST_FILE.test(name) || TEST_CLASS_FILE.test(name) || /^integration_tests\.[a-z0-9]+$/i.test(name);
}

/** What starts a comment in a file type. */
type Syntax = {
  slashes: boolean; // // and /* */, and lines that start with *
  hash: boolean;
  html: boolean; // <!-- -->
  tripleQuotes: boolean; // multi-line strings, never comments
  backticks: boolean; // multi-line template strings
};
const none: Syntax = { slashes: false, hash: false, html: false, tripleQuotes: false, backticks: false };
const SYNTAX: Record<string, Syntax> = {};
const syntax = (exts: string[], s: Partial<Syntax>) => {
  for (const e of exts) SYNTAX[e] = { ...none, ...s };
};
syntax(["js", "ts", "tsx", "jsx", "mjs", "cjs", "go"], { slashes: true, backticks: true });
syntax(["dart", "kt", "swift", "java"], { slashes: true, tripleQuotes: true });
syntax(["rs", "cs", "c", "cpp", "h", "qml"], { slashes: true });
syntax(["php"], { slashes: true, hash: true });
syntax(["vue", "svelte"], { slashes: true, html: true, backticks: true });
syntax(["cshtml"], { slashes: true, html: true });
syntax(["html", "md"], { html: true });
syntax(["py"], { hash: true, tripleQuotes: true });
syntax(["rb", "sh", "yaml", "yml"], { hash: true });

const syntaxOf = (file: string): Syntax => SYNTAX[file.slice(file.lastIndexOf(".") + 1).toLowerCase()] ?? none;

type State = { block: "*/" | "-->" | null; triple: string | null; backtick: boolean; doc: boolean };
type Range = [number, number, boolean];

/** Finds the commented parts of one line and carries multi-line state to the next. */
function scan(line: string, syn: Syntax, state: State): Range[] {
  const ranges: Range[] = [];
  const n = line.length;
  if (syn.slashes && state.block === null && state.triple === null && !state.backtick && line.trimStart().startsWith("*")) {
    return [[0, n, false]];
  }
  let i = 0;
  while (i < n) {
    if (state.block) {
      const end = line.indexOf(state.block, i);
      const stop = end === -1 ? n : end + state.block.length;
      ranges.push([i, stop, state.doc]);
      if (end === -1) return ranges;
      state.block = null;
      i = stop;
      continue;
    }
    if (state.triple) {
      const end = line.indexOf(state.triple, i);
      if (end === -1) return ranges;
      state.triple = null;
      i = end + 3;
      continue;
    }
    if (state.backtick) {
      const end = line.indexOf("`", i);
      if (end === -1) return ranges;
      state.backtick = false;
      i = end + 1;
      continue;
    }
    const c = line[i]!;
    if (c === '"' || c === "'") {
      if (syn.tripleQuotes && line.startsWith(c.repeat(3), i)) {
        state.triple = c.repeat(3);
        i += 3;
        continue;
      }
      let j = i + 1;
      while (j < n && line[j] !== c) j += line[j] === "\\" ? 2 : 1;
      i = j < n ? j + 1 : i + 1; // an unclosed quote is just a character
      continue;
    }
    if (c === "`" && syn.backticks) {
      state.backtick = true;
      i++;
      continue;
    }
    if (syn.slashes && c === "/" && line[i + 1] === "/" && line[i - 1] !== ":") {
      ranges.push([i, n, (line[i + 2] === "/" && line[i + 3] !== "/") || line[i + 2] === "!"]);
      return ranges;
    }
    if (syn.slashes && c === "/" && line[i + 1] === "*") {
      state.block = "*/";
      state.doc = line[i + 2] === "*" && line[i + 3] !== "/";
      const end = line.indexOf("*/", i + 2);
      if (end === -1) {
        ranges.push([i, n, state.doc]);
        return ranges;
      }
      ranges.push([i, end + 2, state.doc]);
      state.block = null;
      i = end + 2;
      continue;
    }
    if (syn.html && line.startsWith("<!--", i)) {
      const end = line.indexOf("-->", i + 4);
      if (end === -1) {
        state.block = "-->";
        state.doc = false;
        ranges.push([i, n, false]);
        return ranges;
      }
      ranges.push([i, end + 3, false]);
      i = end + 3;
      continue;
    }
    if (syn.hash && c === "#" && (i === 0 || /\s/.test(line[i - 1]!))) {
      ranges.push([i, n, false]);
      return ranges;
    }
    i++;
  }
  return ranges;
}

const BOUNDARY = /[\s"'`(),;=<>|\[\]+*^\\]/;
const LEADING_BASE = /^(?:\{\}|\$[A-Za-z_][\w.]*|%s)(?::\d+)?(?=\/)/;

/** Every {...} or ${...} part, nested ones included, becomes {}: it is a variable, whatever is inside. */
export function collapseBraces(token: string): string {
  let out = "";
  let depth = 0;
  token = token.replace(/\\\((?:[^()]|\([^()]*\))*\)/g, "{}");
  for (const c of token) {
    if (c === "{") {
      if (depth === 0) out = out.replace(/\$$/, "") + "{}";
      depth++;
    } else if (c === "}" && depth > 0) depth--;
    else if (depth === 0) out += c;
  }
  return depth === 0 ? out : token; // a part that never closes stays as it is
}

/**
 * Where the whole address starts: from the hit to the left up to the start of the string,
 * template or word-like token. A {...} or ${...} part counts as one piece, even with spaces in it.
 */
export function tokenStart(line: string, at: number): number {
  let j = at;
  while (j > 0) {
    const c = line[j - 1]!;
    if (c === "}") {
      let depth = 0;
      let k = j - 1;
      for (; k >= 0; k--) {
        if (line[k] === "}") depth++;
        else if (line[k] === "{" && --depth === 0) break;
      }
      if (k < 0) break;
      j = k > 0 && line[k - 1] === "$" ? k - 1 : k;
      continue;
    }
    if (c === ")") { // a Swift \(...) part is a variable too
      let depth = 0;
      let k = j - 1;
      for (; k >= 0; k--) {
        if (line[k] === ")") depth++;
        else if (line[k] === "(" && --depth === 0) break;
      }
      if (k > 0 && line[k - 1] === "\\") {
        j = k - 1;
        continue;
      }
    }
    if (BOUNDARY.test(c)) break;
    j--;
  }
  return j;
}

/** Where the address ends: a {...} or ${...} part that the match cut off is finished, and what follows it is added. */
function tokenEnd(line: string, start: number, end: number): number {
  const tail = /[^\s"'`<>\\)]/;
  for (;;) {
    let depth = 0;
    for (let k = start; k < end; k++) {
      if (line[k] === "{") depth++;
      else if (line[k] === "}") depth = Math.max(0, depth - 1);
    }
    let moved = false;
    for (let k = end; depth > 0 && k < line.length; k++) {
      if (line[k] === "{") depth++;
      else if (line[k] === "}") depth--;
      end = k + 1;
      moved = true;
    }
    if (depth > 0) return end; // never closed: the text is cut by the line end
    if (line.startsWith("\\(", end)) { // a Swift \(...) part
      let open = 0;
      for (let k = end + 1; k < line.length; k++) {
        if (line[k] === "(") open++;
        else if (line[k] === ")" && --open === 0) {
          end = k + 1;
          moved = true;
          break;
        }
      }
    }
    const placeholder = /^<[^<>\s/"'`]*>/.exec(line.slice(end));
    if (placeholder && line[end - 1] === "/") { // /path/<id>
      end += placeholder[0].length;
      moved = true;
    }
    while (end < line.length && tail.test(line[end]!)) {
      end++;
      moved = true;
    }
    if (!moved) return end;
  }
}

/** A base held in a variable ($base/..., {base}/...) is not part of the address: what follows stays partial. */
export function withoutBase(token: string): string {
  if (/^https?:/i.test(token)) return token;
  let out = token;
  for (let guard = 0; guard < 3; guard++) {
    const m = LEADING_BASE.exec(out);
    if (!m) break;
    out = out.slice(m[0].length);
  }
  return out;
}

/** Finds every Kréta address in a source text. Pure: the file name only sets the comment rules. */
export function extract(text: string, file: string): Hit[] {
  if (/(^|\/)manifest[^/]*\.json$/i.test(file)) return []; // URL patterns of a browser extension: permissions, not requests
  const syn = syntaxOf(file);
  const state: State = { block: null, triple: null, backtick: false, doc: false };
  const hits: Hit[] = [];
  text.split("\n").forEach((line, index) => {
    const comments = scan(line, syn, state);
    if (line.length > MAX_LINE) return;
    let covered = 0; // a later match inside an address already taken is the same address
    for (const m of line.matchAll(ADDRESS)) {
      const at = m.index;
      if (at < covered) continue;
      const range = comments.find(([from, to]) => at >= from && at < to);
      const start = tokenStart(line, at);
      const end = tokenEnd(line, start, at + m[0].length);
      covered = end;
      if (isCheck(line, start, end)) continue;
      const joined = line.slice(start, end).endsWith("/") && /^["'`]\s*\+/.test(line.slice(end)); // "/path/" + id
      hits.push({
        raw: withoutBase(collapseBraces(line.slice(start, end))) + (joined ? "{}" : ""),
        file,
        line: index + 1,
        commented: range !== undefined,
        doc: range?.[2] ?? false,
      });
    }
  });
  return hits;
}

function listFiles(dir: string, rel = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name.toLowerCase())) found.push(...listFiles(dir, path));
    } else if (entry.isFile() && EXTENSIONS.some((e) => entry.name.endsWith(e)) && !TEST_FILE.test(entry.name) && !TEST_CLASS_FILE.test(entry.name)) {
      found.push(path);
    }
  }
  return found;
}

/** The source files of a repository, and the app files the walk took for tests; never an excluded file. */
const sourceFiles = (dir: string, appFiles: ReadonlySet<string>, excluded: ReadonlySet<string>): string[] =>
  [...new Set([...listFiles(dir), ...[...appFiles].filter((f) => existsSync(join(dir, f)))])].filter((f) => !excluded.has(f.toLowerCase()));

/** Walks a checked-out repository: no test files unless listed in appFiles, no build output, nothing over 900 kB, no symlinks, no excluded file. */
export function extractRepo(dir: string, appFiles: ReadonlySet<string> = new Set(), excluded: ReadonlySet<string> = new Set()): Hit[] {
  const hits: Hit[] = [];
  for (const path of sourceFiles(dir, appFiles, excluded).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const full = join(dir, path);
    let text: string;
    try {
      if (statSync(full).size > MAX_FILE) continue;
      text = readFileSync(full, "utf8");
    } catch {
      continue;
    }
    hits.push(...extract(text, path));
  }
  return hits;
}

/** All the text of a checked-out repository, lowercase: to see whether the app uses a word anywhere. */
export function repoText(dir: string, appFiles: ReadonlySet<string>, excluded: ReadonlySet<string> = new Set()): string {
  const parts: string[] = [];
  for (const path of sourceFiles(dir, appFiles, excluded)) {
    const full = join(dir, path);
    try {
      if (statSync(full).size > MAX_FILE) continue;
      parts.push(readFileSync(full, "utf8").toLowerCase());
    } catch {}
  }
  return parts.join("\n");
}
