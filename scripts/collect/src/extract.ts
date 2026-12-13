import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export type Hit = { raw: string; file: string; line: number; commented: boolean };

const TAIL = String.raw`[^\s"'` + "`" + String.raw`<>\\)`;
const ADDRESS = new RegExp(
  [
    String.raw`https?://[a-z0-9.\-{}$<>_\[\]]*e-?kreta\.hu${TAIL}]*`,
    String.raw`https?://kretamobile\.blob${TAIL}]*`,
    String.raw`/?(?:ellenorzo|naplo|mapi|dktapi|lep)/(?:api/)?(?:v\d|intezmenyek)${TAIL},]*`,
    String.raw`/?api/v\d/${TAIL},]+`,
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
  ".git", "node_modules", "build", "dist", ".next", "target", "Pods", ".dart_tool", "vendor", "ios-build",
  "test", "tests", "__tests__", "spec", "specs", "fixtures",
]);
const TEST_FILE = /(_test\.|\.test\.|\.spec\.)|^test_.*\.py$/;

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

type State = { block: "*/" | "-->" | null; triple: string | null; backtick: boolean };
type Range = [number, number];

/** Finds the commented parts of one line and carries multi-line state to the next. */
function scan(line: string, syn: Syntax, state: State): Range[] {
  const ranges: Range[] = [];
  const n = line.length;
  if (syn.slashes && state.block === null && state.triple === null && !state.backtick && line.trimStart().startsWith("*")) {
    return [[0, n]];
  }
  let i = 0;
  while (i < n) {
    if (state.block) {
      const end = line.indexOf(state.block, i);
      const stop = end === -1 ? n : end + state.block.length;
      ranges.push([i, stop]);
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
      ranges.push([i, n]);
      return ranges;
    }
    if (syn.slashes && c === "/" && line[i + 1] === "*") {
      state.block = "*/";
      const end = line.indexOf("*/", i + 2);
      if (end === -1) {
        ranges.push([i, n]);
        return ranges;
      }
      ranges.push([i, end + 2]);
      state.block = null;
      i = end + 2;
      continue;
    }
    if (syn.html && line.startsWith("<!--", i)) {
      const end = line.indexOf("-->", i + 4);
      if (end === -1) {
        state.block = "-->";
        ranges.push([i, n]);
        return ranges;
      }
      ranges.push([i, end + 3]);
      i = end + 3;
      continue;
    }
    if (syn.hash && c === "#" && (i === 0 || /\s/.test(line[i - 1]!))) {
      ranges.push([i, n]);
      return ranges;
    }
    i++;
  }
  return ranges;
}

/** Finds every Kréta address in a source text. Pure: the file name only sets the comment rules. */
export function extract(text: string, file: string): Hit[] {
  const syn = syntaxOf(file);
  const state: State = { block: null, triple: null, backtick: false };
  const hits: Hit[] = [];
  text.split("\n").forEach((line, index) => {
    const comments = scan(line, syn, state);
    if (line.length > MAX_LINE) return;
    for (const m of line.matchAll(ADDRESS)) {
      const at = m.index;
      hits.push({
        raw: m[0],
        file,
        line: index + 1,
        commented: comments.some(([from, to]) => at >= from && at < to),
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
      if (!SKIP_DIRS.has(entry.name)) found.push(...listFiles(dir, path));
    } else if (entry.isFile() && EXTENSIONS.some((e) => entry.name.endsWith(e)) && !TEST_FILE.test(entry.name)) {
      found.push(path);
    }
  }
  return found;
}

/** Walks a checked-out repository: no test files, no build output, nothing over 900 kB, no symlinks. */
export function extractRepo(dir: string): Hit[] {
  const hits: Hit[] = [];
  for (const path of listFiles(dir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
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
