import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DataError, SlugSchema, type Dataset, type Problem, type Usage } from "@kreta-docs/schema";
import { parse } from "yaml";
import { z } from "zod";

// A `called` usage should show the line that sends the request, not only the one that holds the address.
// A search for words can only point to the usages without such a line. Whether the state is right, a person decides.

const FILE = "checked-calls.yaml";

/** Usages of one app that a person has read: they are calls, and their lines show it in a way the words below do not know. */
const CheckedSchema = z.strictObject({
  app: SlugSchema,
  reason: z.string().min(10),
  calls: z.array(z.string().regex(/^\S+ [a-z-]+\/\S+$/, 'a method and an endpoint, for example "GET mobile/sajat-orarendelemek"')).min(1),
});
export type Checked = z.infer<typeof CheckedSchema>;

/** data/checked-calls.yaml; a missing file means nothing. */
export function loadChecked(dataDir: string): Checked[] {
  const file = join(dataDir, FILE);
  if (!existsSync(file)) return [];
  const result = z.array(CheckedSchema).safeParse(parse(readFileSync(file, "utf8")) ?? []);
  if (!result.success) throw new DataError(result.error.issues.map((i) => `${FILE}: ${i.path.join(".")}: ${i.message}`));
  return result.data;
}

const SENDS = [
  // the verbs and the things of an HTTP client, also as a part of a name: getAPI(, http.Get(, fetchAll(, $client->
  /fetch|request|axios|curl|https?\.|session\b|client\b/i,
  /(?<![a-z])(?:get|post|put|delete|patch|send|req|call|follow|upstream|download|upload|submit)\w*(?:(?:::)?<[^()]*>)?\s*\(/i,
  /\.(?:text|json)\s*\(/,
  // any function that is waited for
  /\bawait\b|\.await\b/,
  // a form, a link or another way to open a page in the browser
  /<form\b|\bformaction\b|\.click\(/i,
  /\bhref\b|\blink\s*:|\bLocation\s*:|\blocation\.(?:replace|assign)\(|\b(?:launch|open|navigate|redirect|goto|load)\w*\s*\(/i,
];

const QUOTED = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g;
const COMMENT = /^\s*(?:\/\/|\/\*|\*|#)/;
/** The head of a function up to its name, which says what can be called and not that it is: "pub fn get_page", "def get_page". */
const HEAD = /^\s*(?:[a-z()]+\s+)*(?:fn|fun|func|def|function)\s+(?:\([^)]*\)\s*)?\w+/;
/** The line at `index` and, when it is an argument or a value, the lines above it up to the call. */
function callAt(lines: readonly string[], index: number): string[] {
  let first = index;
  while (first > 0 && index - first < 12 && /[(,=]\s*$/.test(lines[first - 1]!)) first--;
  return lines.slice(first, index + 1);
}

/** Whether the line looks like a place that sends a request or opens an address. Quoted text, comments and the names of new functions do not count. */
export const looksLikeSending = (lines: readonly string[], line: number): boolean =>
  callAt(lines, line - 1).some((text) => !COMMENT.test(text) && SENDS.some((words) => words.test(text.replace(QUOTED, '""').replace(HEAD, ""))));

const nameOf = (endpoint: string, usage: Usage) => `${usage.method} ${endpoint}`;

/**
 * The `called` usages that show no line that looks like sending and that nobody has checked, as notices; and the
 * checks that fit no such usage (any more), as problems. `read` gives null for a file that must not be opened.
 */
export function checkCalls(
  ds: Dataset,
  checked: Checked[],
  read: (app: string, file: string) => string[] | null,
): { problems: Problem[]; notices: Problem[] } {
  const silent = ds.endpoints.flatMap((e) => e.usage
    .filter((u) => u.state === "called" && !u.evidence.some((ev) => {
      if ("url" in ev) return true; // a page is not opened here
      const lines = read(u.app, ev.file);
      return lines === null || looksLikeSending(lines, ev.line);
    }))
    .map((u) => ({ file: `endpoints/${e.id}.yaml`, app: u.app, call: nameOf(e.id, u) })));
  const keyOf = (app: string, call: string) => `${app}\0${call}`;
  const known = new Set(silent.map(({ app, call }) => keyOf(app, call)));
  const marked = checked.flatMap(({ app, calls }) => calls.map((call) => ({ app, call })));
  const isMarked = new Set(marked.map(({ app, call }) => keyOf(app, call)));
  const problems = marked
    .filter(({ app, call }, i) => !known.has(keyOf(app, call)) || marked.findIndex((m) => m.app === app && m.call === call) !== i)
    .map(({ app, call }) => ({ file: FILE, message: `${app}: ${call}: not needed: listed twice, not a called usage, or its lines already show the call` }));
  const notices = silent
    .filter(({ app, call }) => !isMarked.has(keyOf(app, call)))
    .map(({ file, app, call }) => ({ file, message: `${app} ${call.split(" ")[0]}` }));
  return { problems, notices };
}
