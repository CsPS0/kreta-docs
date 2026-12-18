import { describe, expect, test } from "bun:test";
import type { Dataset } from "@kreta-docs/schema";
import { getData } from "@/lib/data";
import { builtPage } from "./built";

const ds = getData();

type Text = { at: string; text: string | undefined };

/** Texts in which backticks mark code: DataText shows them. */
const markedTexts = ({ endpoints, fields }: Dataset): Text[] => [
  ...endpoints.flatMap((e) => [
    { at: `${e.id}: addressNote`, text: e.addressNote },
    { at: `${e.id}: summary`, text: e.summary },
    { at: `${e.id}: why`, text: e.why?.text },
    ...e.quirks.map((text) => ({ at: `${e.id}: quirks`, text })),
    ...e.operations.flatMap((o) => [
      { at: `${e.id}: responseNote`, text: o.responseNote },
      ...o.params.map((p) => ({ at: `${e.id}: ${p.name}`, text: p.note })),
      ...o.errors.map((text) => ({ at: `${e.id}: errors`, text })),
    ]),
    ...e.usage.flatMap((u) => [
      { at: `${e.id}: ${u.app} how`, text: u.how },
      { at: `${e.id}: ${u.app} why`, text: u.why?.text },
    ]),
  ]),
  ...fields.flatMap((l) => l.fields.map((f) => ({ at: `${l.name}.${f.name}`, text: f.note }))),
];

/** Texts that are shown letter by letter. */
const plainTexts = ({ endpoints, apps, sources, leftOut, history = [] }: Dataset): Text[] => [
  ...endpoints.map((e) => ({ at: `${e.id}: title`, text: e.title })),
  ...apps.flatMap((a) => [a.familyReason, a.statusReason, a.login, a.summary].map((text) => ({ at: `apps/${a.slug}`, text }))),
  ...sources.map((s) => ({ at: `sources: ${s.slug}`, text: s.covers })),
  ...leftOut.map((l) => ({ at: `left-out: ${l.path}`, text: l.reason })),
  ...history.flatMap((h) => [h.title, h.text, h.note].map((text) => ({ at: `history: ${h.date}`, text }))),
];

/** Words that look like the folder name of a project and are something else. */
const NOT_A_PROJECT = [
  "asztali", // "asztali alkalmazás", not Asztal
  "weboldala", "weboldalára", "weboldalra", // a web page, not Fecnify
  "tinta mappa", // a folder inside rm2-vellum-packages
];

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const right = new Set([...[...ds.apps, ...ds.sources].map((x) => x.name), ...NOT_A_PROJECT]);
const folders = new Set(ds.apps.map((a) => a.slug).filter((slug) => !right.has(slug)));
const longestFirst = [...right, ...folders].sort((a, b) => b.length - a.length);
const NAME = new RegExp(`(?<![\\p{L}\\d_./@-])(?:${longestFirst.map(escaped).join("|")})(?![\\d_/@]|\\.[a-z])`, "gu");

/** The folder names a text calls projects by, where the project has another name. Code in backticks, paths and addresses do not count. */
const folderNames = (text: string): string[] =>
  (text.replace(/`[^`]*`/g, " ").match(NAME) ?? []).filter((name) => folders.has(name));

const found = (texts: Text[], look: (text: string) => string[]) =>
  texts.flatMap(({ at, text = "" }) => look(text).map((word) => `${at}: ${word}`));

describe("projects are called by their name, not by their folder", () => {
  test("the search finds a folder name, also with an ending, and nothing else", () => {
    expect(folderNames("A weboldal és a radirban a kreta-js-ből, (naplo).")).toEqual(["weboldal", "radir", "kreta-js", "naplo"]);
    expect(folderNames("Asztali alkalmazás asztali gépre, a Radír weboldala, `naplo`, kreta-api-python, a/naplo, naplo/x.ts, pala.dart")).toEqual([]);
  });

  test("in the data", () => expect(found([...markedTexts(ds), ...plainTexts(ds)], folderNames)).toEqual([]));

  test.each(["/", "/bejelentkezes", "/gyakorloszerver", "/gyakorloszerver/sajat-fiok", "/szabalyok", "/forrasok", "/kimaradt", "/tortenet", "/alkalmazasok"])("on %s", (route) => {
    let text = "";
    // An address is shown in pieces: put them together, so that a part of it is not read as a word.
    const html = builtPage(route).replaceAll('</span><wbr/><span class="inline-block max-w-full break-all">', "");
    new HTMLRewriter().on("main", { text: (t) => void (text += t.lastInTextNode ? `${t.text} ` : t.text) }).transform(html);
    expect(folderNames(text)).toEqual([]);
  });
});

test("no raw Markdown where a text is shown letter by letter", () =>
  expect(found(plainTexts(ds), (text) => text.match(/`|\*\*|\]\(/g) ?? [])).toEqual([]));

test("code marks come in pairs", () =>
  expect(found(markedTexts(ds), (text) => (text.split("`").length % 2 ? [] : [text]))).toEqual([]));
