import { expect, test } from "bun:test";
import { extract } from "../src/extract.ts";

const commentedOf = (text: string, file: string) => extract(text, file).map((h) => h.commented);

test("commented code is marked", () =>
  expect(extract('// get("/ellenorzo/v3/sajat/Ertekelesek")', "a.ts")[0]?.commented).toBe(true));

test("a hit has its file, line and raw text", () =>
  expect(extract('x\nget("/ellenorzo/V3/Sajat/Ertekelesek?a=1")', "lib/a.dart")).toEqual([
    { raw: "/ellenorzo/V3/Sajat/Ertekelesek?a=1", file: "lib/a.dart", line: 2, commented: false },
  ]));

test("code is not marked", () =>
  expect(commentedOf('get("/ellenorzo/v3/sajat/Ertekelesek");', "a.ts")).toEqual([false]));

test("a trailing comment marks only the part after the sign", () =>
  expect(commentedOf('get("/ellenorzo/v3/sajat/A"); // was "/ellenorzo/v3/sajat/B"', "a.ts")).toEqual([false, true]));

test("// in an address is not a comment", () =>
  expect(commentedOf('const u = "https://idp.e-kreta.hu/connect/token";', "a.ts")).toEqual([false]));

test("// inside a string is not a comment", () =>
  expect(commentedOf('const s = "a//b"; get("/ellenorzo/v3/sajat/A")', "a.ts")).toEqual([false]));

test("a trailing comment after a string with an address", () =>
  expect(commentedOf('final u = "https://idp.e-kreta.hu/connect/token"; // "/ellenorzo/v3/sajat/B"', "a.dart")).toEqual([false, true]));

test("block comments span lines", () =>
  expect(commentedOf('/* old\n/ellenorzo/v3/sajat/A\n*/ get("/ellenorzo/v3/sajat/B")', "a.js")).toEqual([true, false]));

test("block lines starting with a star are comments", () =>
  expect(commentedOf(" * GET /ellenorzo/v3/sajat/A", "A.java")).toEqual([true]));

test("# comments in Python, Ruby, shell and YAML", () => {
  expect(commentedOf("# /ellenorzo/v3/sajat/A", "a.py")).toEqual([true]);
  expect(commentedOf("x = 1  # /ellenorzo/v3/sajat/A", "a.rb")).toEqual([true]);
  expect(commentedOf("curl /ellenorzo/v3/sajat/A # old", "a.sh")).toEqual([false]);
  expect(commentedOf("url: /ellenorzo/v3/sajat/A # old", "a.yaml")).toEqual([false]);
});

test("# is not a comment elsewhere", () => {
  expect(commentedOf("# /ellenorzo/v3/sajat/A", "README.md")).toEqual([false]);
  expect(commentedOf("#[doc] /ellenorzo/v3/sajat/A", "a.rs")).toEqual([false]);
  expect(commentedOf("#define U /ellenorzo/v3/sajat/A", "a.c")).toEqual([false]);
  expect(commentedOf("get('/ellenorzo/v3/sajat/A#top')", "a.py")).toEqual([false]);
});

test("// is not a comment in Python", () =>
  expect(commentedOf("x = a // b + '/ellenorzo/v3/sajat/A'", "a.py")).toEqual([false]));

test("a Python docstring is not a comment", () =>
  expect(commentedOf('"""\n# GET /ellenorzo/v3/sajat/A\n"""', "a.py")).toEqual([false]));

test("HTML comments span lines", () =>
  expect(commentedOf("<!-- old\n/ellenorzo/v3/sajat/A -->\n/ellenorzo/v3/sajat/B", "a.html")).toEqual([true, false]));

test("very long lines are skipped", () =>
  expect(extract(`/ellenorzo/v3/sajat/A ${"x".repeat(3000)}`, "a.js")).toEqual([]));
