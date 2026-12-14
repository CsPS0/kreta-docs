import type { Confidence, Dataset, Endpoint, Group, Method, Operation } from "@kreta-docs/schema";
// By its file: the package's index also loads YAML from disk, which cannot run in the browser.
import { confidenceOf } from "@kreta-docs/schema/src/confidence";
import { GROUP_ORDER } from "./groups";

/** What the list, its filters and the search know about an endpoint. It travels to the browser, so it is kept small. */
export type SearchEntry = Pick<Endpoint, "path" | "title"> & {
  /** "<group>/<slug>", which is also the end of its page's address. */
  id: string;
  /** Left out when every school has its own host. */
  host?: string;
  methods: Method[];
  effects: Operation["effect"][];
  confidence: Confidence;
  /** The apps that use it, as places in SearchIndex.apps. */
  apps: number[];
};

/** Endpoints in the order the list shows them, and the apps that use any of them, by name. */
export type SearchIndex = { endpoints: SearchEntry[]; apps: { slug: string; name: string }[] };

export const groupOf = (entry: SearchEntry): Group => entry.id.slice(0, entry.id.indexOf("/")) as Group;

export const pageOf = (entry: SearchEntry) => `/vegpontok/${entry.id}` as const;

export function buildIndex(ds: Dataset): SearchIndex {
  const used = new Set(ds.endpoints.flatMap((e) => e.usage.map((u) => u.app)));
  const apps = ds.apps
    .filter(({ slug }) => used.has(slug))
    .map(({ slug, name }) => ({ slug, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "hu"));
  const place = new Map(apps.map(({ slug }, i) => [slug, i]));

  const endpoints = ds.endpoints.map((e): SearchEntry => ({
    id: e.id,
    path: e.path,
    ...(e.host !== "school" && { host: e.host }),
    ...(e.title !== undefined && { title: e.title.normalize("NFC") }),
    methods: [...new Set(e.operations.map((o) => o.method))],
    effects: [...new Set(e.operations.map((o) => o.effect))],
    confidence: confidenceOf(e, ds),
    apps: [...new Set(e.usage.map((u) => u.app))].flatMap((slug) => place.get(slug) ?? []),
  }));
  endpoints.sort((a, b) =>
    GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b))
    || b.apps.length - a.apps.length
    || a.path.localeCompare(b.path, "hu"));
  return { endpoints, apps };
}

/** Longer than any address or question. What comes after it is not read. */
export const LONGEST_QUERY = 1000;

/** How far an address is looked for in pasted code. A login header alone can be longer than LONGEST_QUERY. */
export const LONGEST_INPUT = 10_000;

/** Without accents and in lower case, and as long as the text in its composed (NFC) form. */
const fold = (text: string): string =>
  text.normalize("NFC").replace(/[^\0-\x7f]/g, (c) => c.normalize("NFD").charAt(0)).toLowerCase();

function decodeOnce(text: string): string {
  return text.replace(/(?:%[0-9a-f]{2})+/gi, (encoded) => {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return encoded;
    }
  });
}

/** Undoes what code does to an address: escapes, up to three deep, and variables, which all become {}. */
const readable = (text: string): string =>
  decodeOnce(decodeOnce(decodeOnce(text))).replaceAll("\\/", "/").replace(/\$?\{\{?[^{}"'`/]*\}?\}/g, "{}");

/** "name:password@", and the first part of an e-mail address. */
const USER = /(^|[\s"'`<>(=]|:\/\/)[^\s"'`<>/?#(=]*@/g;

/** Where an address ends in code. An id such as 8842,TanitasiOra keeps its comma, and {} its braces. */
const AROUND_ADDRESS =
  /[\s"'`\u2018-\u201f\u00ab\u00bb()[\]<>|\\\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]|(?<!\d),|,(?!\p{L})|\{(?!\})|(?<!\{)\}/u;

const KRETA_HOST = /kreta.*\.(hu|net)$/i;
const ANY_HOST = /^\{\}$|^localhost$|:\d+$|^[^.].*\.[a-z]{2,}$/i;
const PROPER_HOST = /^(?:localhost|[\p{L}\p{N}{}_-]+(?:\.[\p{L}\p{N}{}_-]+)+)(?::\d+)?$/iu;

/**
 * The first address in what somebody typed or pasted, as host and path alone. "" when an address has begun
 * but has neither yet. Undefined when there is none: then the input is words.
 */
function addressIn(input: string): string | undefined {
  // The user part goes before decoding too: an encoded slash in a password would hide where it ends.
  const text = readable(input.slice(0, LONGEST_INPUT).replace(USER, "$1")).replace(USER, "$1");
  let begun = false;
  for (const piece of text.split(AROUND_ADDRESS)) {
    const scheme = /^[^?#]*?:\/\//.exec(piece)?.[0];
    const rest = scheme !== undefined ? piece.slice(scheme.length) : piece.replace(/^\/\/+(?=[^/]+\.[^/]+\/)/, "");
    const cut = rest.replace(/[?#;&].*$/s, "");
    const first = cut.split("/", 1)[0]!;
    const isAddress = scheme !== undefined || first === ""
      || (cut.includes("/") ? ANY_HOST.test(first) || /^\$\w+$/.test(first) : KRETA_HOST.test(first));
    if (!isAddress) continue;

    const host = first.replace(/^.*@/, "").replace(/[.:]+$/, "");
    const hidesUser = /^[^/]*[?#][^/]*@/.test(rest);
    const path = cut.slice(first.length).replace(/[.:!]+$/, "").split("/").filter((segment) => segment !== "");
    const address = (PROPER_HOST.test(host) && !hidesUser ? host : "") + path.map((segment) => `/${segment}`).join("");
    if (address !== "" && !hidesUser) return address.slice(0, LONGEST_QUERY);
    begun ||= scheme !== undefined;
  }
  return begun ? "" : undefined;
}

function wordsIn(input: string): string[] {
  return readable(input.slice(0, LONGEST_QUERY))
    .trim()
    .replace(/^["'`(]+|["'`(),;]+$/g, "")
    .replace(/^(get|post|put|patch|delete)\s+(?=\S*\/)/i, "")
    .split(/\s+/)
    .map((word) => word.replace(/[?#].*$/, "").replace(/\/+/g, "/").replace(/\/$/, ""))
    .filter((word) => word !== "");
}

/**
 * What is worth searching for in what somebody typed or pasted, folded: the first address in it, without
 * scheme, user part and query, or else its words with one space between them.
 */
export const cleanQuery = (input: string): string => fold(addressIn(input) ?? wordsIn(input).join(" "));

/**
 * Whether letters alone look like a random code. In the names of the API a capital starts a word of some
 * length, at least every fourth letter or so is a vowel, and no more than five consonants follow each other.
 */
function looksRandom(text: string): boolean {
  if (text.length < 12) return false;
  const letters = fold(text).replace(/[^a-z]/g, "");
  const words = text.split(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|[^\p{L}]/u).filter((word) => word !== "");
  const vowels = letters.match(/[aeiouy]/g)?.length ?? 0;
  return text.length < words.length * 3.2 || vowels < letters.length * 0.27 || /[^aeiouy]{6}/.test(letters);
}

/** Puts {} in place of every part of a path that is no plain word: numbers, ids, codes, name=value. */
const withoutIds = (path: string): string =>
  path.split("/").map((segment) =>
    /^v\d+$/i.test(segment) || (/^[\p{L}\p{M}{}._~-]{0,64}$/u.test(segment) && !looksRandom(segment)) ? segment : "{}",
  ).join("/");

const isPlainWord = (word: string): boolean =>
  /^[\p{L}\p{M}\p{N}{}()/.,+!_-]+$/u.test(word)
  // The parts of a path are looked at one by one, in withoutIds().
  && (word.includes("/") || (!(word.length >= 16 && /\d/.test(word)) && !looksRandom(word)));

/**
 * What may stand in the page's own address, where it gets into the history, into links and into logs.
 * Of an address only its host and path, without ids. Words only if all of them are plain ones.
 * Searching for it finds what the input finds.
 */
export function shareableQuery(input: string): string {
  const address = addressIn(input);
  if (address !== undefined) {
    const slash = address.indexOf("/");
    return slash < 0 ? address : address.slice(0, slash) + withoutIds(address.slice(slash));
  }
  const words = wordsIn(input);
  return words.every(isPlainWord) ? words.map((word) => (word.includes("/") ? withoutIds(word) : word)).join(" ") : "";
}

/** Words of a question that say nothing about what is asked. */
const SMALL_WORDS = new Set("a az egy es is mi mit mire valo van melyik hogy hogyan an the what which how of to for do does".split(" "));

type Term =
  | { kind: "word"; text: string }
  /** `path` is "" when only a host was given. */
  | { kind: "address"; host?: string; path: string };

function readTerms(input: string): Term[] {
  const all = [...new Set(cleanQuery(input).split(" ").filter((text) => text !== ""))];
  const telling = all.filter((text) => !SMALL_WORDS.has(text));
  return (telling.length > 0 ? telling : all).map((text) => {
    const slash = text.indexOf("/");
    const first = slash < 0 ? text : text.slice(0, slash);
    if (slash < 0 ? KRETA_HOST.test(first) : ANY_HOST.test(first))
      return { kind: "address", host: first.replace(/:\d+$/, ""), path: text.slice(first.length) };
    return slash < 0 ? { kind: "word", text } : { kind: "address", path: text };
  });
}

let lastRead: { input: string; terms: Term[] } | undefined;

/** Every row of a list asks for the terms of the same input, which can be long pasted code. */
function termsOf(input: string): Term[] {
  if (lastRead?.input !== input) lastRead = { input, terms: readTerms(input) };
  return lastRead.terms;
}

/** From and to, as in slice(). */
export type Range = [from: number, to: number];
type Match = { score: number; path: Range[]; title: Range[] };

function occurrences(text: string, word: string): Range[] {
  const found: Range[] = [];
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) found.push([at, at + word.length]);
  return found;
}

/** A word starts after anything that is no letter or digit, and at a capital letter after a small one. */
const startsWord = (text: string, at: number): boolean =>
  !/[\p{L}\p{N}]/u.test(text[at - 1] ?? "") || /^\p{Ll}\p{Lu}/u.test(text.slice(at - 1, at + 1));

/** The start of a word counts more than its middle, and a title or the end of an address more than its beginning. */
function matchWord(entry: SearchEntry, word: string): Match | undefined {
  const title = entry.title ?? "";
  const match: Match = { score: 0, path: occurrences(fold(entry.path), word), title: occurrences(fold(title), word) };
  const lastPart = entry.path.replace(/(\/\{\})+$/, "").lastIndexOf("/");
  for (const [at] of match.path)
    match.score = Math.max(match.score, !startsWord(entry.path, at) ? 1 : at > lastPart ? 3 : 2);
  for (const [at] of match.title) match.score = Math.max(match.score, startsWord(title, at) ? 3 : 1);
  return match.score > 0 ? match : undefined;
}

/** Ids have a digit in them; v1 is a version. */
const isId = (segment: string): boolean => segment.includes("{}") || (/\d/.test(segment) && !/^v\d+$/.test(segment));

/** Lays the asked address over the endpoint's, segment by segment. The last one may still be half typed. */
function matchAddress(entry: SearchEntry, asked: string): Match | undefined {
  const path = fold(entry.path);
  const own = path.split("/").slice(1);
  const wanted = asked.split("/").filter((segment) => segment !== "");
  const last = wanted.length - 1;
  let best: { score: number; range: Range } | undefined;

  for (let at = 0, start = 1; at + last < own.length; start += own[at]!.length + 1, at++) {
    let halfTyped = false;
    let guessed = 0;
    const fits = wanted.every((segment, i) => {
      const there = own[at + i]!;
      if (segment === there || segment === `${there}.json`) return true;
      if (there === "{}") {
        if (!isId(segment)) guessed++;
        return true;
      }
      halfTyped = i === last && there.startsWith(segment);
      return halfTyped;
    });
    const whole = at === 0 && wanted.length === own.length;
    // A plain word in the place of a blank may be a school's code, if all the rest is there. The fewer, the better.
    if (!fits || (guessed > 0 && !whole)) continue;
    const score = guessed > 0 ? 1 + 1 / guessed : halfTyped || at + wanted.length < own.length ? 4 : whole ? 8 : 6;
    if (best && best.score >= score) continue;
    const before = own.slice(at, at + last).reduce((sum, segment) => sum + segment.length + 1, start);
    const to = before + (halfTyped ? wanted[last]! : own[at + last]!).length;
    best = { score, range: [asked.startsWith("/") ? start - 1 : start, to] };
  }
  if (best) return { score: best.score, path: [best.range], title: [] };

  const inside = occurrences(path, asked);
  return inside.length > 0 ? { score: 1, path: inside, title: [] } : undefined;
}

function matchTerm(entry: SearchEntry, term: Term): Match | undefined {
  if (term.kind === "word") return matchWord(entry, term.text);
  return term.path === "" ? { score: 0, path: [], title: [] } : matchAddress(entry, term.path);
}

/** The ids of the endpoints that fit every word and address in `input`, best first. */
export function search(index: SearchIndex, input: string): string[] {
  const terms = termsOf(input);
  if (terms.length === 0) return [];
  const sharedHosts = new Set(index.endpoints.map((e) => e.host));
  const onHost = (e: SearchEntry, host: string) => e.host === (sharedHosts.has(host) ? host : undefined);

  /** Undefined when a term does not fit. An endpoint on another host than the asked one comes after the others. */
  const scoreOf = (entry: SearchEntry, fitsOtherwise: (word: string) => boolean): number | undefined => {
    let sum = 0;
    for (const term of terms) {
      const match = matchTerm(entry, term);
      if (!match && !(term.kind === "word" && fitsOtherwise(term.text))) return undefined;
      sum += match?.score ?? 0;
      if (term.kind === "address" && term.host !== undefined && !onHost(entry, term.host)) {
        if (term.path === "") return undefined;
        sum -= 1;
      }
    }
    return sum;
  };
  const scored = (fitsOtherwise: (entry: SearchEntry, word: string) => boolean) =>
    index.endpoints.flatMap((entry) => {
      const score = scoreOf(entry, (word) => fitsOtherwise(entry, word));
      return score === undefined ? [] : [{ entry, score }];
    });

  const query = cleanQuery(input);
  const named = index.apps.findIndex(({ name }) => cleanQuery(name) === query);
  const names = index.apps.map(({ slug, name }) => `${slug} ${fold(name)}`);
  // Many apps are called something with "kreta" or "naplo": a part of a name counts only when no address has it.
  let found = scored(() => false);
  if (found.length === 0) found = scored((entry, word) => entry.apps.some((app) => names[app]!.includes(word)));
  else if (named >= 0) {
    const known = new Set(found.map(({ entry }) => entry));
    found.push(...index.endpoints.filter((e) => e.apps.includes(named) && !known.has(e)).map((entry) => ({ entry, score: 0 })));
  }

  return found
    .sort((a, b) => b.score - a.score || b.entry.apps.length - a.entry.apps.length
      || a.entry.path.length - b.entry.path.length)
    .map(({ entry }) => entry.id);
}

function joined(ranges: Range[]): Range[] {
  const result: Range[] = [];
  for (const [from, to] of ranges.sort((a, b) => a[0] - b[0])) {
    const before = result.at(-1);
    if (before && from <= before[1]) before[1] = Math.max(before[1], to);
    else result.push([from, to]);
  }
  return result;
}

/** Where a row's address and title hold what was searched for. */
export function hitsIn(entry: SearchEntry, input: string): { path: Range[]; title: Range[] } {
  const matches = termsOf(input).flatMap((term) => matchTerm(entry, term) ?? []);
  return { path: joined(matches.flatMap((m) => m.path)), title: joined(matches.flatMap((m) => m.title)) };
}
