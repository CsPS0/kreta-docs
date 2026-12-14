import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Usage } from "@kreta-docs/schema";
import { dataset, endpoint } from "../../../packages/schema/test/helpers.ts";
import { checkCalls, loadChecked, looksLikeSending, type Checked } from "../src/calls.ts";

const last = (...lines: string[]) => looksLikeSending(lines, lines.length);

describe("a line that looks like sending", () => {
  test.each([
    "final res = await http.get(url, headers: headers);",
    "r = requests.post(url, data=form)",
    "let res = self.agent.get(url).call()?;",
    "resp, err := c.Get(url)",
    "$this->client->request('GET', $url);",
    "final data = await _getAPI(KretaAPI.grades(code));",
    "return self._get('student')",
    "val response = service.getGrades(token)",
    "let resp = self.get_response::<Attachment>(id, headers)?;",
    "for (const path of paths) fetch(path);",
    "private fun token(form: FormBody) = http.newCall(Request.Builder().url(tokenUrl).build())",
    "var r = new XMLHttpRequest();",
    'curl -X POST "$URL"',
  ])("calls: %s", (line) => expect(last(line)).toBe(true));

  test.each([
    '<a href="https://idp.e-kreta.hu/Account/Login">Belépés</a>',
    'window.location.href = "/Home/Logout";',
    "window.location.replace(url);",
    "res.writeHead(302, { Location: url });",
    "launchUrl(Uri.parse(url));",
    '<form action="/account/login" method="post">',
    "if (b) b.click();",
  ])("opens a page or sends a form: %s", (line) => expect(last(line)).toBe(true));

  test.each([
    'const url = "https://idp.e-kreta.hu/connect/token";',
    'static const grades = "/ellenorzo/v3/sajat/Ertekelesek";',
    'const what = "GET request, send it with fetch(url)";',
    "const what = 'requests.get(url)';",
    "// fetch(url) sends the request",
    " * await client.get(url)",
    "# requests.get(url)",
    "pub fn download_attachment_to(",
    "async def get_grades(self):",
    "func (a *Api) GetGrades(url string) string {",
    "const target = widget(url);",
    'if (url.contains("/account/loginwithtwofactor")) {',
    "",
  ])("is none: %s", (line) => expect(last(line)).toBe(false));

  test("an argument or a value belongs to the call above it, and nothing else does", () => {
    expect(last("final res = await client.get(", "  Uri.parse(", '    "/ellenorzo/v3/sajat/Ertekelesek",')).toBe(true);
    expect(last("window.location.href =", '  "/Home/Logout";')).toBe(true);
    expect(last("await client.get(other);", 'final url = "/ellenorzo/v3/sajat/Ertekelesek";')).toBe(false);
    expect(looksLikeSending(['final url = "/x";', "await client.get(url);"], 1)).toBe(false);
  });

  test("a line past the end of the file is none", () => expect(looksLikeSending(["await get(url)"], 5)).toBe(false));
});

describe("checkCalls", () => {
  const files: Record<string, string[]> = { "a.js": ['const url = "/x";', "fetch(url);"] };
  const read = (_app: string, file: string) => files[file] ?? null;
  const usage = (line: number, over: Partial<Usage> = {}): Usage =>
    ({ app: "alpha", method: "GET", state: "called", evidence: [{ file: "a.js", line }], ...over }) as Usage;
  const run = (usages: Usage[], checked: Checked[] = []) =>
    checkCalls(dataset({ endpoints: [{ ...endpoint(), id: "mobile/x", usage: usages }] }), checked, read);
  const mark = (...calls: string[]): Checked => ({ app: "alpha", reason: "Egy közös függvény küldi.", calls });

  test("a call that only shows the address is a notice, not a problem", () =>
    expect(run([usage(1)])).toEqual({ problems: [], notices: [{ file: "endpoints/mobile/x.yaml", message: "alpha GET" }] }));

  test("a call with one line that sends is fine", () =>
    expect(run([usage(1, { evidence: [{ file: "a.js", line: 1 }, { file: "a.js", line: 2 }] })])).toEqual({ problems: [], notices: [] }));

  test("other states, web pages and files that may not be read give no notice", () => {
    const others = (["unchecked", "defined-only", "docs-only"] as const).map((state) => usage(1, { state }));
    expect(run([
      ...others, usage(1, { evidence: [{ url: "https://example.invalid", readOn: "2026-12-13" }] }), usage(1, { evidence: [{ file: "closed.js", line: 1 }] }),
    ])).toEqual({ problems: [], notices: [] });
  });

  test("a checked call gives no notice; another method of it still does", () =>
    expect(run([usage(1), usage(1, { method: "POST" })], [mark("GET mobile/x")]))
      .toEqual({ problems: [], notices: [{ file: "endpoints/mobile/x.yaml", message: "alpha POST" }] }));

  test("a check that fits nothing is a problem", () => {
    expect(run([usage(2)], [mark("GET mobile/x")]).problems.map((p) => p.message)).toEqual([expect.stringContaining("alpha: GET mobile/x: not needed")]);
    expect(run([usage(1, { state: "defined-only" })], [mark("GET mobile/x")]).problems).toHaveLength(1);
    expect(run([usage(1)], [mark("GET mobile/x", "GET mobile/y")]).problems).toHaveLength(1);
    expect(run([usage(1)], [mark("GET mobile/x"), mark("GET mobile/x")]).problems).toHaveLength(1);
  });
});

describe("checked-calls.yaml", () => {
  const work = mkdtempSync(join(tmpdir(), "collect-calls-"));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  const load = (text: string) => {
    writeFileSync(join(work, "checked-calls.yaml"), text);
    return loadChecked(work);
  };

  test("may be missing", () => {
    mkdirSync(join(work, "none"));
    expect(loadChecked(join(work, "none"))).toEqual([]);
  });

  test("needs a reason and calls in their form", () => {
    expect(load("- {app: a, reason: Egy közös függvény küldi., calls: [GET mobile/x]}\n")).toHaveLength(1);
    for (const bad of ["{app: a, calls: [GET mobile/x]}", "{app: a, reason: rövid, calls: [GET mobile/x]}", "{app: a, reason: Egy közös függvény küldi., calls: []}",
      "{app: a, reason: Egy közös függvény küldi., calls: [mobile/x]}", "{app: ../a, reason: Egy közös függvény küldi., calls: [GET mobile/x]}"])
      expect(() => load(`- ${bad}\n`)).toThrow(/checked-calls\.yaml: 0\./);
  });
});
