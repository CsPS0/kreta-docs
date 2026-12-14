import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { extract, extractRepo, isTestPath } from "../src/extract.ts";

const commentedOf = (text: string, file: string) => extract(text, file).map((h) => h.commented);

test("commented code is marked", () =>
  expect(extract('// get("/ellenorzo/v3/sajat/Ertekelesek")', "a.ts")[0]?.commented).toBe(true));

test("a hit has its file, line and raw text", () =>
  expect(extract('x\nget("/ellenorzo/V3/Sajat/Ertekelesek?a=1")', "lib/a.dart")).toEqual([
    { raw: "/ellenorzo/V3/Sajat/Ertekelesek?a=1", file: "lib/a.dart", line: 2, commented: false, doc: false },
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

const raws = (text: string, file = "a.ts") => extract(text, file).map((h) => h.raw);

describe("the whole address", () => {
  test("a Dart string with a base variable keeps what follows the base", () =>
    expect(raws('"$eugyintezesBase/integration-kretamobile-api/v1/kommunikacio/uzenetek/kuld";', "a.dart"))
      .toEqual(["/integration-kretamobile-api/v1/kommunikacio/uzenetek/kuld"]));

  test("a template with parts in braces is one address", () =>
    expect(raws("`/intezmenyek/alkalmazottak/${id(teacherId)}/uzenofalak/${id(b)}/tanulok/uzenetek/regi`"))
      .toEqual(["/intezmenyek/alkalmazottak/{}/uzenofalak/{}/tanulok/uzenetek/regi"]));

  test("a Rust format string drops its base", () =>
    expect(raws('http.get(format!("{DKT_ENTRY}/intezmenyek/bff/url"))', "a.rs")).toEqual(["/intezmenyek/bff/url"]));

  test("a word-like token in text starts at the space before it", () =>
    expect(raws("GET eugyintezes.e-kreta.hu/integration-kretamobile-api/v1/x", "a.md"))
      .toEqual(["eugyintezes.e-kreta.hu/integration-kretamobile-api/v1/x"]));

  test("a Swift interpolation is a variable", () =>
    expect(raws('URL(string: "\\(schoolOrigin)/Adminisztracio/SzerepkorValaszto/ChangeRole")', "a.swift"))
      .toEqual(["/Adminisztracio/SzerepkorValaszto/ChangeRole"]));

  test("a path that ends in a slash and is joined to a variable ends in a placeholder", () => {
    expect(raws('url + "/mapi/api/v1/HaziFeladat/TanarHaziFeladat/" + id')).toEqual(["/mapi/api/v1/HaziFeladat/TanarHaziFeladat/{}"]);
    expect(raws('url + "/mapi/api/v1/Lesson?fromDate=" + d')).toEqual(["/mapi/api/v1/Lesson?fromDate="]);
  });

  test("a Swift interpolation after the address is part of it", () =>
    expect(raws('get(from: base.appending(path: "api/v1/kreta/alkalmazottak/\\(path)"))', "a.swift")).toEqual(["api/v1/kreta/alkalmazottak/{}"]));

  test("a placeholder in angle brackets after a slash is part of the address", () => {
    expect(raws("GET eugyintezes.e-kreta.hu/integration-kretamobile-api/v1/kommunikacio/postaladaelemek/<azonosito>", "a.md"))
      .toEqual(["eugyintezes.e-kreta.hu/integration-kretamobile-api/v1/kommunikacio/postaladaelemek/<azonosito>"]);
    expect(raws("<code>/api/v1/x/</code>", "a.html")).toEqual(["/api/v1/x/"]);
  });

  test("a port after a base is part of the base", () =>
    expect(raws("`${this.links.PROD}:443/api/v2/Institute`")).toEqual(["/api/v2/Institute"]));

  test("a host with a conditional in it still gives the whole address", () =>
    expect(raws('x = `https://${a ? `${b}` : ""}.e-kreta.hu/Adminisztracio/ElfelejtettJelszo`')).toEqual([
      "https://{}.e-kreta.hu/Adminisztracio/ElfelejtettJelszo",
    ]));

  test("a path joined to a base in code stays partial", () => {
    expect(raws('base + "/tanulok/orarend"')).toEqual(["/tanulok/orarend"]);
    expect(raws('get(`${base}/tanulok/orarend`)')).toEqual(["/tanulok/orarend"]);
  });

  test("a relative path in a string starts at the quote", () =>
    expect(raws('byClasses: "kreta/tanulok/osztalyok",')).toEqual(["kreta/tanulok/osztalyok"]));

  test("text before the address in a sentence is not taken", () =>
    expect(raws('log("Calling /api/v1/kreta/status now")')).toEqual(["/api/v1/kreta/status"]));
});

describe("documentation comments", () => {
  const doc = (text: string, file: string) => extract(text, file).map((h) => [h.commented, h.doc]);
  test("/// and /** are documentation, // and /* are not", () => {
    expect(doc("/// GET /ellenorzo/v3/sajat/A", "a.dart")).toEqual([[true, true]]);
    expect(doc("//! GET /ellenorzo/v3/sajat/A", "a.rs")).toEqual([[true, true]]);
    expect(doc("/** GET /ellenorzo/v3/sajat/A */", "a.ts")).toEqual([[true, true]]);
    expect(doc("/**\n * GET /ellenorzo/v3/sajat/A\n */", "a.ts")).toEqual([[true, true]]);
    expect(doc('// get("/ellenorzo/v3/sajat/A")', "a.ts")).toEqual([[true, false]]);
    expect(doc("/* /ellenorzo/v3/sajat/A */", "a.ts")).toEqual([[true, false]]);
    expect(doc("//// /ellenorzo/v3/sajat/A", "a.ts")).toEqual([[true, false]]);
    expect(doc("# /ellenorzo/v3/sajat/A", "a.py")).toEqual([[true, false]]);
  });
  test("code is neither", () => expect(doc('get("/ellenorzo/v3/sajat/A")', "a.ts")).toEqual([[false, false]]));
});

describe("test files and folders are skipped, whatever the case", () => {
  const dir = mkdtempSync(join(tmpdir(), "collect-walk-"));
  const line = 'get("https://klik.e-kreta.hu/ellenorzo/v3/sajat/Foo");\n';
  const put = (rel: string) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), line);
  };
  for (const rel of [
    "src/api.ts", "latest.js", "Tests/A.swift", "KretaStudent/Tests/B.swift", "Sources/LoginAttemptTests.swift",
    "Sources/FooTest.java", "src/endpoints/announced_tests.rs", "tests_ical.py", "test_x.py", "x_test.go", "x.test.ts", "x.spec.ts", "Test/C.kt", "__tests__/d.js",
  ]) put(rel);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const walked = (appFiles?: Set<string>) => [...new Set(extractRepo(dir, appFiles).map((h) => h.file))].sort();
  test("only real source files are read", () => {
    expect(walked()).toEqual(["latest.js", "src/api.ts", "src/endpoints/announced_tests.rs"]);
  });
  test("a listed app file is read although its name or folder looks like a test", () => {
    expect(walked(new Set(["tests_ical.py", "Test/C.kt"]))).toEqual(["Test/C.kt", "latest.js", "src/api.ts", "src/endpoints/announced_tests.rs", "tests_ical.py"]);
  });
  test("an excluded file is never read, not even when it is also a listed app file", () => {
    const excluded = new Set(["src/api.ts", "tests_ical.py"]);
    expect([...new Set(extractRepo(dir, new Set(["tests_ical.py"]), excluded).map((h) => h.file))].sort())
      .toEqual(["latest.js", "src/endpoints/announced_tests.rs"]);
  });
  test("a listed app file the walk reads anyway gives its hits once", () => {
    expect(extractRepo(dir, new Set(["src/api.ts"])).filter((h) => h.file === "src/api.ts")).toHaveLength(1);
  });
});

describe("addresses that are only checked or described are no hits", () => {
  const raws = (line: string, file = "a.ts") => extract(line + "\n", file).map((h) => h.raw);
  const X = "/Intezmeny/Faliujsag";

  test("includes, contains, startsWith and hasPrefix checks", () => {
    expect(raws(`if (window.location.href.includes("${X}")) {`)).toEqual([]);
    expect(raws(`if (url.contains('kommunikacio/uzenetek')) {`, "a.dart")).toEqual([]);
    expect(raws(`if (location.Contains("/connect/authorize/callback", StringComparison.OrdinalIgnoreCase))`, "a.cs")).toEqual([]);
    expect(raws(`path.contains("/adminisztracio/belepeskezelo") ||`, "a.swift")).toEqual([]);
    expect(raws(`#expect(x.hasPrefix("/connect/authorize/callback?"))`, "a.swift")).toEqual([]);
  });

  test("a regular expression", () => {
    expect(raws(`final m = RegExp(r'href="(/connect/authorize/callback[^"]+)"').firstMatch(html);`, "a.dart")).toEqual([]);
    expect(raws(`Match m = Regex.Match(html, "href=\\"([^\\"]*connect/authorize/callback[^\\"]*)\\"");`, "a.cs")).toEqual([]);
  });

  test("a Referer value or a refererPath value, but not the request next to it", () => {
    expect(raws(`'Referer' => 'https://klik.e-kreta.hu/Adminisztracio/Login',`, "a.php")).toEqual([]);
    expect(raws(`r.setValue("\\(origin)${X}", forHTTPHeaderField: "Referer")`, "a.swift")).toEqual([]);
    expect(raws(`KretaEndpoint(path: "/Home/EUgyUzenetekRecheck", refererPath: "${X}")`, "a.swift")).toEqual(["/Home/EUgyUzenetekRecheck"]);
  });

  test("a request that only has a check elsewhere on the line is kept", () =>
    expect(raws(`const r = await get("${X}"); if (r.url.includes("x")) {}`)).toEqual([X]));

  test("the URL patterns of a manifest, also manifest_fox.json, are no hits", () => {
    expect(raws(`"https://*.e-kreta.hu/Adminisztracio/Profil*",`, "ext/manifest_fox.json")).toEqual([]);
  });

  test("the URL patterns of a manifest are no hits", () =>
    expect(raws(`"https://*.e-kreta.hu/Adminisztracio/Profil*",`, "ext/manifest.json")).toEqual([]));
});

test("isTestPath knows test folders and test files in any case", () => {
  for (const f of ["Tests/A.swift", "a/Tests/B.swift", "tests_ical.py", "crates/x/integration_tests.rs", "kreta_cli_test.py", "LoginAttemptTests.swift"]) expect(isTestPath(f)).toBe(true);
  for (const f of ["src/api.ts", "src/endpoints/announced_tests.rs", "latest.js"]) expect(isTestPath(f)).toBe(false);
});
