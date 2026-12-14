import { describe, expect, test } from "bun:test";
import { checkComplete, checkDataset, GroupSchema, type Dataset, type Endpoint, type Operation } from "../src/index.ts";
import { app, dataset, endpoint, fieldList, source, usage } from "./helpers.ts";

const op = (over: Partial<Operation> = {}): Operation => ({
  method: "GET", effect: "read", params: [], response: "List", errors: [], ...over,
});
const base = (over: Partial<Dataset> = {}) =>
  dataset({
    apps: [app("folio", "folio")],
    sources: [source("nzx", "nzx")],
    fields: [fieldList("List", [{ name: "id", type: "integer" }], { id: 1 })],
    ...over,
  });
const messages = (ds: Dataset) => checkDataset(ds).map((p) => p.message);
const ep = (over: Partial<Endpoint> = {}) => endpoint({ operations: [op()], ...over });

describe("checkDataset", () => {
  test("a clean dataset has no problems", () =>
    expect(checkDataset(base({ endpoints: [ep({ usage: [usage("folio")], sources: ["nzx"] })] }))).toEqual([]));

  test("an app or source that no endpoint uses is fine", () =>
    expect(checkDataset(base({ endpoints: [ep()], apps: [app("folio", "folio"), app("idle", "idle")], sources: [source("nzx", "nzx"), source("idle", "idle")] }))).toEqual([]));

  test("unknown app", () => {
    const p = checkDataset(base({ endpoints: [ep({ usage: [usage("ghost")] })] }));
    expect(p).toEqual([{ file: "endpoints/mobile/a.yaml", message: expect.stringContaining('unknown app "ghost"') }]);
  });
  test("unknown source", () =>
    expect(messages(base({ endpoints: [ep({ sources: ["ghost"] })] }))).toEqual([expect.stringContaining('unknown source "ghost"')]));
  test("unknown field list in a response, also as a list", () => {
    const ds = base({ endpoints: [ep({ operations: [op({ response: "Nope[]" })] })] });
    expect(messages(ds)).toEqual([expect.stringContaining('unknown field list "Nope[]"')]);
  });
  test("a response that is a list of a known field list is fine", () =>
    expect(checkDataset(base({ endpoints: [ep({ operations: [op({ response: "List[]" })] })] }))).toEqual([]));

  test("same host and path ignoring case, and any placeholder name", () => {
    const ds = base({
      endpoints: [
        ep({ id: "mobile/a", path: "/Sajat/{id}" }),
        ep({ id: "mobile/b", path: "/sajat/{other}", host: "EXAMPLE.invalid" }),
      ],
    });
    const p = checkDataset(ds);
    expect(p).toEqual([{ file: "endpoints/mobile/b.yaml", message: "same host and path as mobile/a" }]);
  });
  test("the same path on two hosts", () => {
    const ds = base({ endpoints: [ep({ id: "mobile/a" }), ep({ id: "mobile/b", host: "other.invalid" })] });
    expect(messages(ds)).toEqual([expect.stringContaining("same path as mobile/a on another host")]);
  });
  test("the same method twice in one endpoint", () =>
    expect(messages(base({ endpoints: [ep({ operations: [op(), op()] })] }))).toEqual([
      expect.stringContaining("method GET appears more than once"),
    ]));

  describe("why.origin author", () => {
    const author = { text: "t", origin: "author" as const };
    test("endpoint level needs a link", () => {
      expect(messages(base({ endpoints: [ep({ why: author })] }))).toEqual([expect.stringContaining("no link")]);
      expect(checkDataset(base({ endpoints: [ep({ why: { ...author, link: "https://example.invalid/x" } })] }))).toEqual([]);
    });
    test("usage level needs a link or evidence", () => {
      const bare = base({ endpoints: [ep({ usage: [usage("folio", { why: author })] })] });
      expect(messages(bare)).toEqual([expect.stringContaining("no link or evidence")]);
      const withEvidence = base({
        endpoints: [ep({ usage: [usage("folio", { why: author, evidence: [{ file: "a.dart", line: 1 }] })] })],
      });
      expect(checkDataset(withEvidence)).toEqual([]);
    });
    test("our-reading needs nothing", () =>
      expect(checkDataset(base({ endpoints: [ep({ why: { text: "t", origin: "our-reading" } })] }))).toEqual([]));
  });

  describe("emoji", () => {
    test("is found in any text value, with its file", () => {
      const ds = base({
        endpoints: [ep({ quirks: ["fine", "bad \u{1F600}"] })],
        apps: [{ ...app("folio", "folio"), summary: "ok \u2705" }],
        leftOut: [{ path: "/x", reason: "\u26A0\uFE0F" }],
      });
      const p = checkDataset(ds);
      expect(p.map((x) => x.file).sort()).toEqual(["apps/folio.yaml", "endpoints/mobile/a.yaml", "left-out.yaml"]);
      expect(p.every((x) => x.message.includes("emoji"))).toBe(true);
      expect(p.find((x) => x.file.startsWith("endpoints"))!.message).toContain("quirks[1]");
    });
    test("Hungarian letters, dashes, arrows and typographic quotes are not emoji", () => {
      const text = "Árvíztűrő tükörfúrógép \u2013 \u2014 \u2192 \u2194 \u201Eidézet\u201D \u00A9";
      expect(checkDataset(base({ endpoints: [ep({ quirks: [text] })] }))).toEqual([]);
    });
  });

  describe("field lists", () => {
    const check = (fields: { name: string; type: string }[], sample: unknown, extra = []) =>
      checkDataset(base({ fields: [fieldList("T", fields, sample), ...extra] })).map((p) => p.message);

    test("a missing field", () =>
      expect(check([{ name: "a", type: "string" }, { name: "b", type: "string" }], { a: "x" })).toEqual([
        expect.stringContaining("T.sample.b: missing"),
      ]));
    test("an extra field", () =>
      expect(check([{ name: "a", type: "string" }], { a: "x", z: 1 })).toEqual([
        expect.stringContaining("T.sample.z: not a field"),
      ]));
    test("a wrongly typed field", () =>
      expect(check([{ name: "a", type: "integer" }], { a: "x" })).toEqual([
        expect.stringContaining("T.sample.a: expected an integer"),
      ]));
    test("optional allows missing and null", () => {
      expect(check([{ name: "a", type: "string?" }], {})).toEqual([]);
      expect(check([{ name: "a", type: "string?" }], { a: null })).toEqual([]);
      expect(check([{ name: "a", type: "string" }], { a: null })).toHaveLength(1);
    });
    test("lists, datetime and unknown", () => {
      const fields = [
        { name: "l", type: "integer[]" }, { name: "d", type: "datetime" }, { name: "u", type: "unknown" },
      ];
      expect(check(fields, { l: [1, 2], d: "2026-01-01T10:00:00Z", u: { any: 1 } })).toEqual([]);
      expect(check(fields, { l: [1, "x"], d: "yesterday", u: 1 })).toEqual([
        expect.stringContaining("T.sample.l[1]"),
        expect.stringContaining("T.sample.d: expected an ISO 8601"),
      ]);
      expect(check([{ name: "l", type: "integer[]" }], { l: 3 })).toEqual([expect.stringContaining("expected a list")]);
    });
    test("a type naming another list is checked recursively", () => {
      const inner = fieldList("Inner", [{ name: "n", type: "number" }], { n: 1 });
      const fields = [{ name: "i", type: "Inner" }, { name: "many", type: "Inner[]" }];
      expect(check(fields, { i: { n: 1 }, many: [{ n: 2 }] }, [inner] as never)).toEqual([]);
      expect(check(fields, { i: { n: "x" }, many: [{ n: 2, q: 1 }] }, [inner] as never)).toEqual([
        expect.stringContaining("T.sample.i.n: expected a number"),
        expect.stringContaining("T.sample.many[0].q: not a field"),
      ]);
    });
    test("an unknown list name or an unparsable type is a problem", () => {
      expect(check([{ name: "a", type: "Ghost[]?" }], { a: [] })).toEqual([expect.stringContaining('unknown field list "Ghost"')]);
      expect(check([{ name: "a", type: "string?[]" }], {})).toEqual([expect.stringContaining("cannot be parsed")]);
      expect(check([{ name: "a", type: "" }], {})).toEqual([expect.stringContaining("cannot be parsed")]);
    });
    test("lists that refer to each other in a circle do not hang", () => {
      const a = fieldList("A", [{ name: "b", type: "B?" }], { b: { a: null } });
      const b = fieldList("B", [{ name: "a", type: "A?" }], { a: { b: null } });
      expect(checkDataset(base({ fields: [a, b] }))).toEqual([]);
    });
    test("a sample that is not an object", () =>
      expect(check([{ name: "a", type: "string" }], [1])).toEqual([expect.stringContaining("expected an object")]));
  });
});

describe("checkComplete", () => {
  const full = (over: Partial<Endpoint> = {}) =>
    ep({
      title: "T", summary: "S", why: { text: "w", origin: "our-reading" },
      usage: [usage("folio")], ...over,
    });
  const run = (e: Endpoint, group = "mobile" as const) => checkComplete(base({ endpoints: [e] }), group).map((p) => p.message);

  test("a complete endpoint has no problems", () => expect(run(full())).toEqual([]));
  test("missing title, summary, why", () => {
    const m = run(full({ title: undefined, summary: " ", why: undefined }));
    expect(m).toEqual(["title is missing", "summary is missing", "why is missing"]);
  });
  test("an unchecked usage", () =>
    expect(run(full({ usage: [usage("folio", { state: "unchecked" })] }))).toEqual([expect.stringContaining("unchecked")]));
  test("a called usage needs how, docs-only does not", () => {
    expect(run(full({ usage: [usage("folio", { how: undefined })] }))).toEqual([expect.stringContaining("no how")]);
    expect(run(full({ usage: [usage("folio", { how: undefined, state: "docs-only" })] }))).toEqual([]);
  });
  test("unknown method or effect needs a responseNote", () => {
    expect(run(full({ operations: [op({ method: "unknown" })] }))).toEqual([expect.stringContaining("unknown")]);
    expect(run(full({ operations: [op({ effect: "unknown" })] }))).toEqual([expect.stringContaining("unknown")]);
    expect(run(full({ operations: [op({ effect: "unknown", responseNote: "why" })] }))).toEqual([]);
  });
  test("an operation needs a response or a responseNote", () => {
    expect(run(full({ operations: [op({ response: undefined })] }))).toEqual([expect.stringContaining("neither response")]);
    expect(run(full({ operations: [op({ response: undefined, responseNote: "empty" })] }))).toEqual([]);
  });
  test("an endpoint with no operations is reported", () =>
    expect(run(full({ operations: [] }))).toEqual(["no operations: even an unknown method needs one operation"]));
  test("an assumed address needs an addressNote", () => {
    expect(run(full({ address: "assumed" }))).toEqual([expect.stringContaining("assumed")]);
    expect(run(full({ address: "assumed", addressNote: "seen in docs" }))).toEqual([]);
  });
  test("only the asked group is checked", () => {
    const incomplete = ep({ id: "idp/x", group: "idp" });
    expect(checkComplete(base({ endpoints: [incomplete] }), "mobile")).toEqual([]);
    expect(checkComplete(base({ endpoints: [incomplete] }), "idp").length).toBeGreaterThan(0);
  });
});

describe("field list problems name the real file", () => {
  test("a bad sample points at its fields file", () => {
    const ds = base({
      fields: [fieldList("T", [{ name: "a", type: "string" }], {})],
      fieldFiles: { T: "fields/web.yaml" },
    });
    expect(checkDataset(ds).map((p) => p.file)).toEqual(["fields/web.yaml"]);
  });
});

describe("checkComplete usage rules by group", () => {
  const full = (over: Partial<Endpoint>) =>
    ep({ title: "T", summary: "S", why: { text: "w", origin: "our-reading" }, ...over });
  const run = (e: Endpoint) => checkComplete(base({ endpoints: [e] }), e.group).map((p) => p.message);
  const unchecked = usage("a", { state: "unchecked" });
  const called = usage("b");

  test("a lenient group accepts unchecked next to a checked usage", () => {
    expect(run(full({ id: "web/x", group: "web", usage: [unchecked, called] }))).toEqual([]);
  });
  test("a lenient group rejects only-unchecked usages", () => {
    expect(run(full({ id: "web/x", group: "web", usage: [unchecked] }))).toEqual([expect.stringContaining("unchecked")]);
  });
  test("a lenient group accepts no usage when there is a source", () => {
    expect(run(full({ id: "web/x", group: "web", usage: [], sources: ["docs"] }))).toEqual([]);
  });
  test("a lenient group rejects no usage and no source", () => {
    expect(run(full({ id: "web/x", group: "web", usage: [] }))).toEqual([expect.stringContaining("no usage and no source")]);
  });
  test("a strict group still needs every usage checked", () => {
    expect(run(full({ id: "mobile/x", group: "mobile", usage: [unchecked, called] }))).toEqual([
      expect.stringContaining("unchecked"),
    ]);
  });
});

test("only the eight named groups are relaxed; every other group is strict", () => {
  const relaxed = ["dkt", "dkt-mobil", "dkt-web", "teacher", "web", "global", "config", "legacy"];
  for (const group of GroupSchema.options) {
    const e = ep({ id: `${group}/x`, group, title: "T", summary: "S", why: { text: "w", origin: "our-reading" },
      usage: [usage("a", { state: "unchecked" }), usage("b")] });
    const found = checkComplete(base({ endpoints: [e] }), group).some((p) => p.message.includes("unchecked"));
    expect([group, found]).toEqual([group, !relaxed.includes(group)]);
  }
});

describe("excluded sources", () => {
  const withUsage = (evidence: Endpoint["usage"][number]["evidence"], appSlug = "a") =>
    endpoint({ usage: [usage(appSlug, { evidence })] });
  const base = (over: Partial<Dataset>) =>
    dataset({ apps: [app("a", "f"), app("ekreta-rs", "f")], excluded: [{ app: "a", file: "x/skipped.js", reason: "r" }], ...over });

  test("evidence of the same app in an excluded file is a problem that names endpoint and app", () => {
    const ds = base({ endpoints: [withUsage([{ file: "x/skipped.js", line: 4 }])] });
    expect(checkDataset(ds)).toEqual([{ file: "endpoints/mobile/a.yaml", message: "usage[0] (a): evidence[0] points to an excluded source" }]);
  });
  test("the same file of another app, and other files, are fine", () => {
    const ds = base({ endpoints: [endpoint({ usage: [usage("ekreta-rs", { evidence: [{ file: "x/skipped.js", line: 1 }] }), usage("a", { evidence: [{ file: "x/other.js", line: 1 }] })] })] });
    expect(checkDataset(ds)).toEqual([]);
  });
  test("a docs.rs link to an excluded file of the ekreta crate is found", () => {
    const ds = base({
      excluded: [{ app: "ekreta-rs", file: "src/endpoints/messages.rs", reason: "r" }],
      endpoints: [withUsage([{ url: "https://docs.rs/ekreta/0.4.5/src/ekreta/endpoints/messages.rs.html#12", readOn: "2026-01-01" }], "ekreta-rs")],
    });
    expect(checkDataset(ds).map((p) => p.message)).toEqual(["usage[0].evidence[0].url: links to an excluded source of ekreta-rs"]);
  });
  test("the file name is compared without regard to case", () => {
    const ds = base({ endpoints: [withUsage([{ file: "X/Skipped.JS", line: 4 }])] });
    expect(checkDataset(ds).map((p) => p.message)).toEqual(["usage[0] (a): evidence[0] points to an excluded source"]);
  });
  test("any text with the repository and the excluded path is a link, also percent-encoded and in another case", () => {
    const link = "https://github.com/X/A/blob/main/x%2FSKIPPED.js#L3";
    const ds = base({
      apps: [{ ...app("a", "f"), repo: "x/a" }, app("ekreta-rs", "f")],
      endpoints: [endpoint({ quirks: [`see ${link}`], why: { text: "t", origin: "our-reading", link } })],
    });
    expect(checkDataset(ds).map((p) => p.message)).toEqual([
      "quirks[0]: links to an excluded source of a", "why.link: links to an excluded source of a",
    ]);
  });
  test("the same path of another repository, or the repository alone, is no link", () => {
    const ds = base({
      apps: [{ ...app("a", "f"), repo: "x/a" }, app("ekreta-rs", "f")],
      endpoints: [endpoint({ quirks: ["https://github.com/y/b/blob/main/x/skipped.js", "https://github.com/x/a"] })],
    });
    expect(checkDataset(ds)).toEqual([]);
  });
  test("an excluded entry names a known app", () => {
    const ds = base({ excluded: [{ app: "ghost", file: "a.js", reason: "r" }] });
    expect(checkDataset(ds)).toEqual([{ file: "excluded-sources.yaml", message: 'excluded[0]: unknown app "ghost"' }]);
  });
  test("manual entries of an excluded file are problems", () => {
    const ds = base({ manualFiles: [{ app: "a", file: "x/skipped.js", where: "ignoreFiles[2]" }, { app: "a", file: "x/ok.js", where: "add[0]" }] });
    expect(checkDataset(ds)).toEqual([{ file: "manual.yaml", message: "ignoreFiles[2] (a): points to an excluded source" }]);
  });
});

describe("usages and methods", () => {
  const withUsages = (usages: ReturnType<typeof usage>[], methods: ("GET" | "POST" | "PUT")[] = ["GET", "POST"]) =>
    checkDataset(dataset({
      apps: [app("a", "f")],
      endpoints: [endpoint({ usage: usages, operations: methods.map((method) => ({ method, effect: "read", params: [], errors: [] })) })],
    })).map((p) => `${p.file}: ${p.message}`);

  test("one app may have a usage for each method of an endpoint", () => {
    expect(withUsages([usage("a", { method: "GET" }), usage("a", { method: "POST" })])).toEqual([]);
  });

  test("one app may not have two usages with the same method", () => {
    expect(withUsages([usage("a", { method: "GET" }), usage("a", { method: "POST" }), usage("a", { method: "GET" })]))
      .toEqual(["endpoints/mobile/a.yaml: usage[2] (a): method GET is already in usage[0]"]);
  });

  test("two apps may use the same method", () => {
    expect(withUsages([usage("a", { method: "GET" }), usage("b", { method: "GET" })])).toEqual(["endpoints/mobile/a.yaml: usage[1]: unknown app \"b\""]);
  });

  test("a usage method must be one of the operations, unless it is unknown", () => {
    expect(withUsages([usage("a", { method: "PUT" })])).toEqual(["endpoints/mobile/a.yaml: usage[0] (a): method PUT is not an operation of this endpoint"]);
    expect(withUsages([usage("a", { method: "unknown" })])).toEqual([]);
  });

  test("an endpoint without operations has nothing to compare with", () => {
    expect(withUsages([usage("a", { method: "GET" })], [])).toEqual([]);
  });
});

describe("the ways an app signs in", () => {
  const withLogin = (over: object) =>
    checkDataset(dataset({ apps: [{ ...app("a", "f"), ...over }] })).map((p) => `${p.file}: ${p.message}`);

  test("stand next to the sentence about its login", () => {
    expect(withLogin({})).toEqual([]);
    expect(withLogin({ login: "Így lép be.", loginWays: ["page", "form"] })).toEqual([]);
  });

  test("are an error without the sentence, when missing, empty or said twice", () => {
    expect(withLogin({ login: "Így lép be." })).toEqual(["apps/a.yaml: login: loginWays must name at least one way"]);
    expect(withLogin({ login: "Így lép be.", loginWays: [] })).toEqual(["apps/a.yaml: login: loginWays must name at least one way"]);
    expect(withLogin({ loginWays: ["page"] })).toEqual(["apps/a.yaml: loginWays: the login text is missing"]);
    expect(withLogin({ login: "Így lép be.", loginWays: ["page", "page"] })).toEqual(["apps/a.yaml: loginWays: a way is named twice"]);
  });
});
