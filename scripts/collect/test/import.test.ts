import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { parse, stringify } from "yaml";
import { cacheRoot, importEndpoints, parseArgs, UsageError, slugFor, toYaml, type Research, type ResearchEndpoint } from "../src/import.ts";

const work = mkdtempSync(join(tmpdir(), "collect-import-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe("slugFor", () => {
  test("slug", () =>
    expect(slugFor("/ellenorzo/v3/Sajat/Ertekelesek/Atlagok/OsztalyAtlagok", "mobile"))
      .toBe("sajat-ertekelesek-atlagok-osztalyatlagok"));
  test("an id placeholder has a name in the slug", () =>
    expect(slugFor("/ellenorzo/v3/Sajat/HaziFeladatok/{}", "mobile")).toBe("sajat-hazifeladatok-id"));
  test("every group drops its own prefix", () => {
    const cases: [string, string, string][] = [
      ["eadmin", "/api/v1/Kommunikacio/Uzenetek", "kommunikacio-uzenetek"],
      ["eadmin-web", "/api/bff/x/y", "x-y"],
      ["dkt-mobil", "/dktapi/mobil/intezmenyek/a", "intezmenyek-a"],
      ["dkt", "/dktapi/intezmenyek/a", "intezmenyek-a"],
      ["dkt-web", "/dktapi/intezmenyek/a", "intezmenyek-a"],
      ["teacher", "/naplo/v3/a/b", "v3-a-b"],
      ["web", "/api/FooApi/Bar", "fooapi-bar"],
      ["idp", "/connect/token", "connect-token"],
      ["config", "/configuration/configurationdescriptor.json", "configuration-configurationdescriptor-json"],
    ];
    for (const [group, path, slug] of cases) expect(slugFor(path, group as never)).toBe(slug);
  });
  test("an e-administration path without its /api/v1 base does not take the name of the one with it", () => {
    expect(slugFor("/api/v1/ideiglenesfajlok", "eadmin")).toBe("ideiglenesfajlok");
    expect(slugFor("/ideiglenesfajlok", "eadmin")).toBe("root-ideiglenesfajlok");
  });
  test("a path without the prefix keeps all its parts", () =>
    expect(slugFor("/Other/Thing", "mobile")).toBe("other-thing"));
});

describe("toYaml", () => {
  test("text that another YAML reader could take for something else is quoted", () => {
    const text = toYaml({ a: "on", b: "no", c: "123", d: "1e3", e: "null", f: "~", g: "/plain/path", h: "true" });
    for (const word of ["on", "no", "123", "1e3", "null", "~", "true"]) expect(text).toContain(`"${word}"`);
    expect(text).toContain("g: /plain/path");
    expect(parse(text)).toEqual({ a: "on", b: "no", c: "123", d: "1e3", e: "null", f: "~", g: "/plain/path", h: "true" });
  });
});

// ---- fixtures

type Files = Record<string, string>;
type Setup = { repos: { slug: string; repo?: string; source?: string; files?: Files }[]; leftOut?: { path: string; reason: string }[] };

let n = 0;
let dataDir: string;
let repoDir: string;
const ep = (over: Partial<ResearchEndpoint> = {}): ResearchEndpoint => ({
  group: "mobile", code: {}, docs: {}, nzx: null, method: [], ...over,
});
const research = (endpoints: Record<string, ResearchEndpoint>): Research => ({ generated: "x", commits: {}, endpoints });
const write = (root: string, rel: string, text: string) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const setup = ({ repos, leftOut }: Setup) => {
  n++;
  dataDir = join(work, `data${n}`);
  repoDir = join(work, `repos${n}`);
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(repoDir, { recursive: true });
  const entries = repos.map((r) => ({
    slug: r.slug, repo: r.repo ?? `o/${r.slug}`, url: `https://x.invalid/${r.slug}`, commit: "a".repeat(40),
    ...(r.source ? { source: r.source } : {}),
  }));
  write(dataDir, "repos.yaml", stringify(entries));
  if (leftOut) write(dataDir, "left-out.yaml", stringify(leftOut));
  for (const r of repos) if (r.files) for (const [f, t] of Object.entries(r.files)) write(repoDir, `${r.slug}/${f}`, t);
};
const call = (r: Research, options: { out?: string; force?: boolean } = { force: true }) => importEndpoints(r, repoDir, dataDir, options);
const read = (id: string) => parse(readFileSync(join(dataDir, "endpoints", `${id}.yaml`), "utf8"));
const url = (path: string) => `https://klik.e-kreta.hu${path}`;
const js = (...lines: string[]) => lines.join("\n") + "\n";

const KEY = "{school}/ellenorzo/v3/sajat/ertekelesek";
const PATH = "/ellenorzo/V3/Sajat/Ertekelesek";

beforeEach(() => setup({ repos: [] }));

describe("importEndpoints", () => {
  test("writes one valid file per endpoint, with the spelling found in the code", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": js("// top", `get("${url(PATH)}");`) } }] });
    const summary = call(research({ [KEY]: ep({ code: { o_alpha: ["api.js:2"] }, method: ["GET"] }) }));
    expect(summary.created).toBe(1);
    expect(read("mobile/sajat-ertekelesek")).toEqual({
      id: "mobile/sajat-ertekelesek", group: "mobile", host: "school", path: PATH, address: "confirmed",
      quirks: [], reviewed: false, verified: null,
      operations: [{ method: "GET", effect: "unknown", params: [], errors: [] }],
      usage: [{ app: "alpha", method: "unknown", state: "unchecked", evidence: [{ file: "api.js", line: 2 }] }],
      sources: [],
    });
    expect(loadDataset(dataDir).endpoints.length).toBe(1);
  });

  test("the spelling is the most common over all code lines, then the one most apps use, then alphabetical", () => {
    const a = url("/ellenorzo/v3/sajat/ertekelesek");
    const b = url(PATH);
    setup({
      repos: [
        { slug: "alpha", files: { "x.js": js(`get("${a}");`, `get("${a}");`) } },
        { slug: "beta", files: { "x.js": js(`get("${b}");`) } },
        { slug: "gamma", files: { "x.js": js(`get("${b}");`) } },
      ],
    });
    const summary = call(research({
      [KEY]: ep({ code: { o_alpha: ["x.js:1", "x.js:2"], o_beta: ["x.js:1"], o_gamma: ["x.js:1"] } }),
    }));
    expect(read("mobile/sajat-ertekelesek").path).toBe(PATH);
    expect(summary.ties).toEqual([{ id: "mobile/sajat-ertekelesek", spellings: [PATH, "/ellenorzo/v3/sajat/ertekelesek"] }]);
  });

  describe("the spelling of an endpoint comes from apps that are not retired", () => {
    const lower = url("/ellenorzo/v3/sajat/ertekelesek");
    const upper = url(PATH);
    const appFile = (slug: string, status: string) => stringify({
      slug, repo: `o/${slug}`, url: `https://x.invalid/${slug}`, commit: "a".repeat(40), name: slug, kind: "app",
      family: slug, familyReason: "x", status, statusReason: "x", license: null, lastActive: "2026-01-01",
    });
    const retire = (...slugs: string[]) => {
      for (const slug of slugs) write(dataDir, `apps/${slug}.yaml`, appFile(slug, "retired"));
    };
    const twoApps = () => {
      setup({
        repos: [
          { slug: "old", files: { "x.js": js(`get("${lower}");`, `get("${lower}");`) } },
          { slug: "new", files: { "x.js": js(`get("${upper}");`) } },
        ],
      });
    };
    const research2 = () => research({ [KEY]: ep({ code: { o_old: ["x.js:1", "x.js:2"], o_new: ["x.js:1"] } }) });

    test("a retired app's lines do not count, even when it has more of them", () => {
      twoApps();
      retire("old");
      const summary = call(research2());
      expect(read("mobile/sajat-ertekelesek").path).toBe(PATH);
      expect(summary.ties).toEqual([]);
    });

    test("without an app file nobody is retired", () => {
      twoApps();
      call(research2());
      expect(read("mobile/sajat-ertekelesek").path).toBe("/ellenorzo/v3/sajat/ertekelesek");
    });

    test("an app that is working or unknown counts", () => {
      twoApps();
      write(dataDir, "apps/old.yaml", appFile("old", "unknown"));
      call(research2());
      expect(read("mobile/sajat-ertekelesek").path).toBe("/ellenorzo/v3/sajat/ertekelesek");
    });

    test("when every app is retired, all of their lines count", () => {
      twoApps();
      retire("old", "new");
      call(research2());
      expect(read("mobile/sajat-ertekelesek").path).toBe("/ellenorzo/v3/sajat/ertekelesek");
    });

    test("a broken app file stops the import and names the file", () => {
      twoApps();
      write(dataDir, "apps/old.yaml", stringify({ slug: "old", status: "retired" }));
      expect(() => call(research2())).toThrow(/apps\/old\.yaml/);
      write(dataDir, "apps/old.yaml", "slug: [unclosed");
      expect(() => call(research2())).toThrow(/apps\/old\.yaml/);
    });

    test("a retired app's usage is still listed", () => {
      twoApps();
      retire("old");
      call(research2());
      expect(read("mobile/sajat-ertekelesek").usage.map((u: { app: string }) => u.app)).toEqual(["new", "old"]);
    });
  });

  test("a tie in lines and apps goes alphabetical", () => {
    const a = url("/ellenorzo/v3/sajat/ertekelesek");
    setup({
      repos: [
        { slug: "alpha", files: { "x.js": js(`get("${a}");`) } },
        { slug: "beta", files: { "x.js": js(`get("${url(PATH)}");`) } },
      ],
    });
    call(research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"], o_beta: ["x.js:1"] } }) }));
    expect(read("mobile/sajat-ertekelesek").path).toBe(PATH);
  });

  test("several methods become several operations", () => {
    setup({ repos: [] });
    call(research({ "{school}/ellenorzo/v3/sajat/bankszamla": ep({ method: ["POST", "DELETE"], docs: {} }) }));
    expect(read("mobile/sajat-bankszamla").operations.map((o: { method: string }) => o.method).sort()).toEqual(["DELETE", "POST"]);
  });

  test("no known method is one unknown operation", () => {
    call(research({ "{school}/ellenorzo/v3/sajat/x": ep() }));
    expect(read("mobile/sajat-x").operations).toEqual([{ method: "unknown", effect: "unknown", params: [], errors: [] }]);
  });

  test("each placeholder gets a path parameter", () => {
    call(research({ "{school}/ellenorzo/v3/sajat/a/{}/b/{}": ep({ method: ["GET"] }) }));
    const e = read("mobile/sajat-a-id-b-id");
    expect(e.path).toBe("/ellenorzo/v3/sajat/a/{}/b/{}");
    expect(e.operations[0].params).toEqual([
      { name: "id", in: "path", required: true },
      { name: "id2", in: "path", required: true },
    ]);
  });

  test("the host is the school or the host name", () => {
    call(research({ "kretamobile.blob.core.windows.net/configuration/a.json": ep({ group: "config" }) }));
    expect(read("config/configuration-a-json")).toMatchObject({ host: "kretamobile.blob.core.windows.net", path: "/configuration/a.json" });
  });

  test("a commented-out hit is defined-only, a docs hit alone is docs-only", () => {
    setup({
      repos: [
        { slug: "alpha", files: { "x.js": js(`// get("${url(PATH)}");`) } },
        { slug: "beta", files: { "README.md": js("# docs", `Call ${url(PATH)} to read.`) } },
      ],
    });
    call(research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"] }, docs: { o_beta: ["README.md:2"] } }) }));
    expect(read("mobile/sajat-ertekelesek").usage).toEqual([
      { app: "alpha", method: "unknown", state: "defined-only", evidence: [{ file: "x.js", line: 1 }] },
      { app: "beta", method: "unknown", state: "docs-only", evidence: [{ file: "README.md", line: 2 }] },
    ]);
  });

  test("an app with code and docs hits gets its code evidence only", () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js(`get("${url(PATH)}");`), "README.md": js(`${url(PATH)}`) } }] });
    call(research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"] }, docs: { o_alpha: ["README.md:1"] } }) }));
    expect(read("mobile/sajat-ertekelesek").usage[0].evidence).toEqual([{ file: "x.js", line: 1 }]);
  });

  test("a repository with a source is a source, never a usage", () => {
    setup({
      repos: [
        { slug: "docs-repo", source: "the-docs", files: { "README.md": js(url(PATH)) } },
        { slug: "kreten-desktop", files: { "README.md": js(url(PATH)) } },
        { slug: "kreta-student-ios-app", files: { "README.md": js(url(PATH)) } },
      ],
    });
    call(research({
      [KEY]: ep({
        docs: { "o_docs-repo": ["README.md:1"], "o_kreten-desktop": ["README.md:1"], "o_kreta-student-ios-app": ["README.md:1"] }, nzx: "someName",
      }),
    }));
    const e = read("mobile/sajat-ertekelesek");
    expect(e.sources).toEqual(["kreta-student-ios-docs", "kreten-desktop-docs", "nzx", "the-docs"]);
    expect(e.usage.map((u: { app: string }) => u.app)).toEqual(["kreta-student-ios-app", "kreten-desktop"]);
  });

  test("a source repository gives its source value", () => {
    setup({ repos: [{ slug: "docs-repo", source: "the-docs" }] });
    call(research({ [KEY]: ep({ docs: { "o_docs-repo": ["README.md:1"] } }) }));
    const e = read("mobile/sajat-ertekelesek");
    expect(e.sources).toEqual(["the-docs"]);
    expect(e.usage).toEqual([]);
  });

  test("a repository that could not be fetched keeps the research lines", () => {
    setup({ repos: [{ slug: "gone" }] });
    const summary = call(research({ [KEY]: ep({ code: { o_gone: ["src/a.js:7"] } }) }));
    expect(read("mobile/sajat-ertekelesek")).toMatchObject({
      address: "assumed", path: "/ellenorzo/v3/sajat/ertekelesek",
      usage: [{ app: "gone", state: "unchecked", evidence: [{ file: "src/a.js", line: 7 }] }],
    });
    expect(summary.notFetched).toEqual(["gone"]);
  });

  test("the code decides the line; a research line that holds nothing is listed", () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js("// a", "// b", `get("${url(PATH)}");`) } }] });
    const summary = call(research({ [KEY]: ep({ code: { o_alpha: ["x.js:2"] } }) }));
    expect(read("mobile/sajat-ertekelesek").usage[0].evidence).toEqual([{ file: "x.js", line: 3 }]);
    expect(summary.movedLines).toEqual([{ app: "alpha", id: "mobile/sajat-ertekelesek", line: "x.js:2" }]);
  });

  test("an address found in a checkout that the research did not list is added", () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js(`get("${url("/ellenorzo/v3/sajat/Neu")}");`) } }] });
    call(research({}));
    expect(read("mobile/sajat-neu").usage).toEqual([
      { app: "alpha", method: "unknown", state: "unchecked", evidence: [{ file: "x.js", line: 1 }] },
    ]);
  });

  test("a research key with nothing in the checkouts stays an endpoint without usage", () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js("// nothing") } }] });
    call(research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"] } }) }));
    expect(read("mobile/sajat-ertekelesek")).toMatchObject({ usage: [], address: "assumed" });
  });

  test("an address written with the host in full is confirmed, a rule-made one is assumed", () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js(`get("/Sajat/Ertekelesek");`) } }] });
    call(research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"] } }) }));
    expect(read("mobile/sajat-ertekelesek").address).toBe("assumed");
  });

  test("rsfilc and the ekreta crate are two apps, each from its own checkout", () => {
    const rs = `    let u = "${url(PATH)}";\n`;
    setup({
      repos: [
        { slug: "rsfilc", repo: "jark/rsfilc", files: { "src/a.rs": rs } },
        { slug: "ekreta-rs", repo: "jark/ekreta-rs", files: { "src/endpoints/m.rs": "// x\n" + rs } },
      ],
    });
    call(research({ [KEY]: ep({ code: { jarjk_rsfilc: ["src/a.rs:1", "ekreta-0.4.5/src/endpoints/m.rs:1"] } }) }));
    expect(read("mobile/sajat-ertekelesek").usage).toEqual([
      { app: "ekreta-rs", method: "unknown", state: "unchecked", evidence: [{ file: "src/endpoints/m.rs", line: 2 }] },
      { app: "rsfilc", method: "unknown", state: "unchecked", evidence: [{ file: "src/a.rs", line: 1 }] },
    ]);
  });

  test("the crate's docs.rs page is the evidence where its checkout lacks the endpoint", () => {
    setup({
      repos: [
        { slug: "rsfilc", repo: "jark/rsfilc", files: { "src/a.rs": `let u = "${url(PATH)}";\n` } },
        { slug: "ekreta-rs", repo: "jark/ekreta-rs", files: { "src/endpoints/n.rs": "// none\n" } },
      ],
    });
    call(research({ [KEY]: ep({ code: { jarjk_rsfilc: ["src/a.rs:1", "ekreta-0.4.5/src/endpoints/n.rs:9"] } }) }));
    expect(read("mobile/sajat-ertekelesek").usage.find((u: { app: string }) => u.app === "ekreta-rs")).toEqual({
      app: "ekreta-rs", method: "unknown", state: "unchecked",
      evidence: [{ url: "https://docs.rs/ekreta/0.4.5/src/ekreta/endpoints/n.rs.html#9", readOn: "2026-12-13" }],
    });
  });

  test("an endpoint nothing found in code has only docs-only usages or sources", () => {
    call(research({ "{school}/ellenorzo/v3/sajat/zzz": ep({ nzx: "n" }) }));
    expect(read("mobile/sajat-zzz")).toMatchObject({ usage: [], sources: ["nzx"], address: "assumed" });
  });

  test("two paths with one slug are an error that names both", () => {
    expect(() => call(research({
      "{school}/ellenorzo/v3/sajat/a-b": ep(),
      "{school}/ellenorzo/v3/sajat/a/b": ep(),
    }))).toThrow(/sajat\/a-b[\s\S]*sajat\/a\/b|sajat\/a\/b[\s\S]*sajat\/a-b/);
    expect(existsSync(join(dataDir, "endpoints"))).toBe(false);
  });

  test("an unknown repository name in the research is an error", () => {
    expect(() => call(research({ [KEY]: ep({ code: { o_nobody: ["a.js:1"] } }) }))).toThrow(/o_nobody/);
  });

  test("candidates in left-out.yaml are skipped", () => {
    setup({ repos: [], leftOut: [{ path: "{school}/ellenorzo/v3/sajat/x", reason: "Nem végpont." }] });
    const summary = call(research({ "{school}/ellenorzo/v3/sajat/x": ep(), "{school}/ellenorzo/v3/sajat/y": ep() }));
    expect(existsSync(join(dataDir, "endpoints/mobile/sajat-x.yaml"))).toBe(false);
    expect(existsSync(join(dataDir, "endpoints/mobile/sajat-y.yaml"))).toBe(true);
    expect(summary.leftOut).toBe(1);
  });

  test("counts per group", () => {
    const summary = call(research({
      "{school}/ellenorzo/v3/sajat/x": ep(),
      "{school}/ellenorzo/v3/sajat/y": ep(),
      "{school}/dktapi/intezmenyek/z": ep({ group: "dkt" }),
    }));
    expect(summary.byGroup).toEqual({ mobile: 2, dkt: 1 });
  });
});

describe("documentation comments, anchors and corrections", () => {
  test("a documentation comment is text about the code, not commented-out code", () => {
    setup({
      repos: [
        { slug: "alpha", files: { "a.dart": js(`/// Calls ${url(PATH)}`, `get("${url(PATH)}");`) } },
        { slug: "beta", files: { "a.dart": js(`/// Calls ${url(PATH)}`) } },
        { slug: "gamma", files: { "a.dart": js(`// get("${url(PATH)}");`) } },
      ],
    });
    call(research({}));
    expect(read("mobile/sajat-ertekelesek").usage).toEqual([
      { app: "alpha", method: "unknown", state: "unchecked", evidence: [{ file: "a.dart", line: 1 }, { file: "a.dart", line: 2 }] },
      { app: "beta", method: "unknown", state: "docs-only", evidence: [{ file: "a.dart", line: 1 }] },
      { app: "gamma", method: "unknown", state: "defined-only", evidence: [{ file: "a.dart", line: 1 }] },
    ]);
  });

  test("operations of one endpoint do not share their parameters as YAML anchors", () => {
    call(research({ "{school}/ellenorzo/v3/sajat/a/{}": ep({ method: ["POST", "DELETE"] }) }));
    const text = readFileSync(join(dataDir, "endpoints/mobile/sajat-a-id.yaml"), "utf8");
    expect(text).not.toMatch(/[&*]a\d/);
    expect(read("mobile/sajat-a-id").operations.map((o: { params: unknown[] }) => o.params.length)).toEqual([1, 1]);
  });

  test("a corrected research key is no endpoint; its methods and source go to its only target", () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js(`get("${url("/ellenorzo/v3/sajat/Real")}");`) } }] });
    write(dataDir, "corrections.yaml", stringify([{ from: "{school}/ellenorzo/v3/sajat/cut", to: ["mobile/sajat-real"], reason: "The address was cut." }]));
    call(research({ "{school}/ellenorzo/v3/sajat/cut": ep({ method: ["GET"], nzx: "name" }) }));
    expect(existsSync(join(dataDir, "endpoints/mobile/sajat-cut.yaml"))).toBe(false);
    expect(read("mobile/sajat-real")).toMatchObject({ sources: ["nzx"], operations: [{ method: "GET" }] });
  });
});

describe("a placeholder word in a documentation address", () => {
  test("a corrected address found in a documentation source is no endpoint; the source counts for its only target", () => {
    setup({ repos: [
      { slug: "alpha", files: { "x.js": js(`get("${url("/ellenorzo/v3/sajat/Real/{}")}");`) } },
      { slug: "docs-repo", source: "the-docs", files: { "README.md": js(url("/ellenorzo/v3/sajat/Real/realid")) } },
    ] });
    write(dataDir, "corrections.yaml", stringify([{ from: "{school}/ellenorzo/v3/sajat/real/realid", to: ["mobile/sajat-real-id"], reason: "The docs wrote the placeholder word into the path." }]));
    call(research({}));
    expect(existsSync(join(dataDir, "endpoints/mobile/sajat-real-realid.yaml"))).toBe(false);
    expect(read("mobile/sajat-real-id").sources).toEqual(["the-docs"]);
  });

  test("a correction that names a target nothing else makes is an error", () => {
    setup({ repos: [{ slug: "docs-repo", source: "the-docs", files: { "README.md": js(url("/ellenorzo/v3/sajat/Real/realid")) } }] });
    write(dataDir, "corrections.yaml", stringify([{ from: "{school}/ellenorzo/v3/sajat/real/realid", to: ["mobile/sajat-real-id"], reason: "x" }]));
    expect(() => call(research({}))).toThrow(/mobile\/sajat-real-id/);
  });
});

describe("running again", () => {
  const r = () => research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"] } }) });
  const edit = (id: string, change: Record<string, unknown>) => {
    const file = join(dataDir, "endpoints", `${id}.yaml`);
    writeFileSync(file, stringify({ ...parse(readFileSync(file, "utf8")), ...change }));
  };

  test("keeps text written by hand", () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js(`get("${url(PATH)}");`) } }] });
    call(r());
    edit("mobile/sajat-ertekelesek", { title: "Értékelések", reviewed: true });
    const summary = call(r());
    expect(read("mobile/sajat-ertekelesek")).toMatchObject({ title: "Értékelések", reviewed: true });
    expect(summary.created).toBe(0);
    expect(summary.unchanged).toBe(1);
  });

  test("leaves a file that needs nothing byte for byte as it was", () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js(`get("${url(PATH)}");`) } }] });
    call(r());
    const file = join(dataDir, "endpoints/mobile/sajat-ertekelesek.yaml");
    writeFileSync(file, "# a comment\n" + readFileSync(file, "utf8"));
    const before = readFileSync(file, "utf8");
    call(r());
    expect(readFileSync(file, "utf8")).toBe(before);
  });

  test("adds the usage of an app that is not listed yet and nothing else", () => {
    setup({
      repos: [
        { slug: "alpha", files: { "x.js": js(`get("${url(PATH)}");`) } },
        { slug: "beta", files: { "x.js": js(`get("${url(PATH)}");`) } },
      ],
    });
    call(r());
    edit("mobile/sajat-ertekelesek", { title: "T" });
    const usageOfAlpha = read("mobile/sajat-ertekelesek").usage[0];
    usageOfAlpha.state = "called";
    usageOfAlpha.how = "by hand";
    edit("mobile/sajat-ertekelesek", { usage: [usageOfAlpha] });
    const summary = call(research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"], o_beta: ["x.js:1"] } }) }));
    const e = read("mobile/sajat-ertekelesek");
    expect(e.title).toBe("T");
    expect(e.usage.map((u: { app: string; state: string }) => [u.app, u.state])).toEqual([["alpha", "called"], ["beta", "unchecked"]]);
    expect(e.usage[0].how).toBe("by hand");
    expect(summary.extended).toBe(1);
  });

  test("an appended usage leaves comments and block text in the file as they were", () => {
    setup({
      repos: [
        { slug: "alpha", files: { "x.js": js(`get("${url(PATH)}");`) } },
        { slug: "beta" },
      ],
    });
    call(research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"] } }) }));
    write(repoDir, "beta/x.js", js(`get("${url(PATH)}");`));
    const file = join(dataDir, "endpoints/mobile/sajat-ertekelesek.yaml");
    const text = readFileSync(file, "utf8");
    const edited = "# written by hand\n" + text.replace("quirks: []", "summary: |\n  First line\n\n  Second   line  # not a comment\nquirks: []");
    writeFileSync(file, edited);
    const summary = call(research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"], o_beta: ["x.js:1"] } }) }));
    expect(summary.extended).toBe(1);
    const after = readFileSync(file, "utf8");
    expect(after.startsWith("# written by hand\n")).toBe(true);
    expect(after).toContain("summary: |\n  First line\n\n  Second   line  # not a comment\n");
    expect(read("mobile/sajat-ertekelesek").usage.map((u: { app: string }) => u.app)).toEqual(["alpha", "beta"]);
  });

  test("does not bring a left-out entry back", () => {
    setup({ repos: [] });
    call(research({ "{school}/ellenorzo/v3/sajat/x": ep() }));
    rmSync(join(dataDir, "endpoints/mobile/sajat-x.yaml"));
    write(dataDir, "left-out.yaml", stringify([{ path: "{school}/ellenorzo/v3/sajat/x", reason: "Nem végpont." }]));
    call(research({ "{school}/ellenorzo/v3/sajat/x": ep() }));
    expect(existsSync(join(dataDir, "endpoints/mobile/sajat-x.yaml"))).toBe(false);
  });
});

describe("the hand-kept file", () => {
  const manual = (text: string) => write(dataDir, "manual.yaml", text);
  const base = js("const root = 'base';", "call(root, 'Foo');", "// call(root, 'Bar');");

  test("an added address becomes a confirmed endpoint with its method and one usage", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": base } }] });
    manual([
      "add:",
      "  - {app: alpha, group: mobile, host: school, path: /ellenorzo/v3/Sajat/Foo, method: GET, file: api.js, line: 2, baseFile: api.js, baseLine: 1}",
      "  - {app: alpha, group: mobile, host: school, path: /ellenorzo/v3/Sajat/Foo, method: GET, file: api.js, line: 2}",
    ].join("\n"));
    const summary = call(research({}));
    expect(summary.created).toBe(1);
    const e = read("mobile/sajat-foo");
    expect(e.address).toBe("confirmed");
    expect(e.operations.map((o: { method: string }) => o.method)).toEqual(["GET"]);
    expect(e.usage).toEqual([{ app: "alpha", method: "GET", state: "unchecked", evidence: [{ file: "api.js", line: 2 }] }]);
  });

  test("a commented entry is defined-only when the app has no other line there", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": base } }] });
    manual("add:\n  - {app: alpha, group: mobile, host: school, path: /ellenorzo/v3/Sajat/Bar, method: unknown, file: api.js, line: 3, commented: true}\n");
    call(research({}));
    const e = read("mobile/sajat-bar");
    expect(e.usage[0].state).toBe("defined-only");
    expect(e.operations.map((o: { method: string }) => o.method)).toEqual(["unknown"]);
  });

  test("an ignored line is not evidence, and an added entry takes its place", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": js(`get("${url("/ellenorzo/v3/Sajat/Wrong")}");`) } }] });
    manual([
      "add:",
      "  - {app: alpha, group: mobile, host: school, path: /ellenorzo/v3/Sajat/Right, method: GET, file: api.js, line: 1}",
      "ignore:",
      "  - {app: alpha, file: api.js, line: 1, reason: a check on the address}",
    ].join("\n"));
    call(research({}));
    expect(existsSync(join(dataDir, "endpoints", "mobile", "sajat-wrong.yaml"))).toBe(false);
    expect(read("mobile/sajat-right").usage[0].evidence).toEqual([{ file: "api.js", line: 1 }]);
  });

  test("an address already found by the extractor gets no second usage and keeps the one spelling", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": js(`get("${url("/ellenorzo/v3/Sajat/Foo")}");`) } }] });
    manual("add:\n  - {app: alpha, group: mobile, host: school, path: /ellenorzo/v3/sajat/foo, method: POST, file: api.js, line: 1}\n");
    call(research({}));
    const e = read("mobile/sajat-foo");
    expect(e.path).toBe("/ellenorzo/v3/Sajat/Foo");
    expect(e.usage).toHaveLength(1);
    expect(e.usage[0].method).toBe("POST");
  });

  test("two different methods on one app and endpoint give two operations and an unknown usage method", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": base } }] });
    manual([
      "add:",
      "  - {app: alpha, group: mobile, host: school, path: /ellenorzo/v3/Sajat/Foo, method: GET, file: api.js, line: 2}",
      "  - {app: alpha, group: mobile, host: school, path: /ellenorzo/v3/Sajat/Foo, method: DELETE, file: api.js, line: 3}",
    ].join("\n"));
    call(research({}));
    const e = read("mobile/sajat-foo");
    expect(e.operations.map((o: { method: string }) => o.method).sort()).toEqual(["DELETE", "GET"]);
    expect(e.usage[0].method).toBe("unknown");
    expect(e.usage[0].evidence).toHaveLength(2);
  });

  test("an added address on the left-out list stays out", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": base } }], leftOut: [{ path: "{school}/ellenorzo/v3/sajat/foo", reason: "teszt" }] });
    manual("add:\n  - {app: alpha, group: mobile, host: school, path: /ellenorzo/v3/Sajat/Foo, method: GET, file: api.js, line: 2}\n");
    const summary = call(research({}));
    expect(summary.created).toBe(0);
    expect(summary.manualLeftOut).toHaveLength(1);
  });

  test("a quirk is kept and a second import changes nothing", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": base } }] });
    manual("add:\n  - {app: alpha, group: mobile, host: school, path: /ellenorzo/v3/Sajat/Foo, method: GET, file: api.js, line: 2, quirk: Egy megjegyzés.}\n");
    call(research({}));
    expect(read("mobile/sajat-foo").quirks).toEqual(["Egy megjegyzés."]);
    const again = call(research({}));
    expect(again).toMatchObject({ created: 0, extended: 0, unchanged: 1 });
  });

  test("a mock server file is no evidence, and an endpoint only it shows is not created", () => {
    setup({ repos: [{ slug: "alpha", files: { "mock/server.py": js(`get("${url("/ellenorzo/v3/Sajat/Mock")}")`), "api.js": js(`get("${url("/ellenorzo/v3/Sajat/Real")}")`) } }] });
    manual("ignoreFiles:\n  - {app: alpha, file: mock/server.py, reason: a fake server}\n");
    call(research({}));
    expect(existsSync(join(dataDir, "endpoints", "mobile", "sajat-mock.yaml"))).toBe(false);
    expect(read("mobile/sajat-real").usage).toHaveLength(1);
  });

  test("an app file named like a test is evidence, also for a line the research names; other test files are not", () => {
    const line = (name: string) => js(`get("${url(`/ellenorzo/v3/Sajat/${name}`)}")`);
    setup({ repos: [{ slug: "alpha", files: { "tests_app.py": line("App"), "tests/app.py": line("Folder"), "tests_other.py": line("Other") } }] });
    manual("appFiles:\n  - {app: alpha, file: tests_app.py, reason: the README starts it}\n  - {app: alpha, file: tests/app.py, reason: part of the app}\n");
    call(research({ "{school}/ellenorzo/v3/sajat/other": ep({ code: { o_alpha: ["tests_other.py:1"] } }) }));
    expect(read("mobile/sajat-app").usage).toMatchObject([{ app: "alpha", state: "unchecked", evidence: [{ file: "tests_app.py", line: 1 }] }]);
    expect(read("mobile/sajat-folder").usage[0].evidence).toEqual([{ file: "tests/app.py", line: 1 }]);
    expect(read("mobile/sajat-other").usage).toEqual([]);
  });

  test("an excluded file gives no evidence, not even a line the research names", () => {
    const line = (name: string) => js(`get("${url(`/ellenorzo/v3/Sajat/${name}`)}")`);
    setup({ repos: [{ slug: "alpha", files: { "secret.js": line("Hidden"), "api.js": line("Shown") } },
      { slug: "beta", files: { "secret.js": line("Hidden") } }] });
    write(dataDir, "excluded-sources.yaml", "- {app: alpha, file: secret.js, reason: Magánadat van benne.}\n");
    call(research({
      "{school}/ellenorzo/v3/sajat/hidden": ep({ code: { o_alpha: ["secret.js:1"], o_beta: ["secret.js:1"] } }),
      "{school}/ellenorzo/v3/sajat/shown": ep({ code: { o_alpha: ["api.js:1"] } }),
    }));
    expect(read("mobile/sajat-hidden").usage.map((u: { app: string }) => u.app)).toEqual(["beta"]);
    expect(read("mobile/sajat-shown").usage[0].evidence).toEqual([{ file: "api.js", line: 1 }]);
  });

  test("an excluded file of an app that is not checked out gets no research evidence either", () => {
    setup({ repos: [{ slug: "alpha" }, { slug: "ekreta-rs", repo: "o/ekreta" }] });
    write(dataDir, "excluded-sources.yaml", "- {app: alpha, file: secret.js, reason: r}\n- {app: ekreta-rs, file: src/endpoints/messages.rs, reason: r}\n");
    call(research({
      "{school}/ellenorzo/v3/sajat/x": ep({ code: { o_alpha: ["secret.js:1", "api.js:2"] }, docs: { o_ekreta: ["ekreta-0.4.5/src/endpoints/messages.rs:5", "ekreta-0.4.5/src/endpoints/other.rs:6"] } }),
    }));
    const usage = read("mobile/sajat-x").usage;
    expect(usage.find((u: { app: string }) => u.app === "alpha").evidence).toEqual([{ file: "api.js", line: 2 }]);
    expect(JSON.stringify(usage)).not.toContain("messages.rs");
    expect(JSON.stringify(usage)).toContain("other.rs");
  });

  test("an excluded file is never opened by a line the research names", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": js(`get("${url("/ellenorzo/v3/Sajat/Shown")}")`) } }] });
    mkdirSync(join(repoDir, "alpha", "Secret.js"));
    write(dataDir, "excluded-sources.yaml", "- {app: alpha, file: secret.js, reason: r}\n");
    expect(() => call(research({ "{school}/ellenorzo/v3/sajat/hidden": ep({ code: { o_alpha: ["Secret.js:1"] } }) }))).not.toThrow();
  });

  test("a research line with a non-canonical file path is refused", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": base } }] });
    for (const bad of ["./api.js:1", "/api.js:1", "a//api.js:1", "../api.js:1"])
      expect(() => call(research({ "{school}/ellenorzo/v3/sajat/x": ep({ code: { o_alpha: [bad] } }) }))).toThrow(/non-canonical/);
  });

  test("an app file of an unknown app is refused", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": base } }] });
    manual("appFiles:\n  - {app: nope, file: tests_app.py, reason: r}\n");
    expect(() => call(research({}))).toThrow(/unknown app/);
  });

  test("a documentation file gives docs-only evidence when the app has no other line", () => {
    setup({ repos: [{ slug: "alpha", files: { "web/index.html": js(`<code>${url("/ellenorzo/v3/Sajat/Doc")}</code>`), "api.js": js(`get("${url("/ellenorzo/v3/Sajat/Doc")}")`) } },
      { slug: "beta", files: { "web/index.html": js(`<code>${url("/ellenorzo/v3/Sajat/Doc")}</code>`) } }] });
    manual("docFiles:\n  - {app: beta, file: web/index.html, reason: the page describes the API}\n");
    call(research({}));
    const usage = read("mobile/sajat-doc").usage;
    expect(usage.find((u: { app: string }) => u.app === "alpha").state).toBe("unchecked");
    expect(usage.find((u: { app: string }) => u.app === "beta").state).toBe("docs-only");
  });

  test("an unknown app in the file is refused", () => {
    setup({ repos: [{ slug: "alpha", files: { "api.js": base } }] });
    manual("add:\n  - {app: nope, group: mobile, host: school, path: /x, method: GET, file: api.js, line: 2}\n");
    expect(() => call(research({}))).toThrow(/unknown app/);
  });
});

describe("writing over hand-written text", () => {
  const r = () => research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"] } }) });
  const withTitle = () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js(`get("${url(PATH)}");`) } }] });
    call(r());
    const file = join(dataDir, "endpoints/mobile/sajat-ertekelesek.yaml");
    writeFileSync(file, stringify({ ...parse(readFileSync(file, "utf8")), title: "T" }));
    return file;
  };

  test("is refused when an endpoint has a title", () => {
    const file = withTitle();
    const before = readFileSync(file, "utf8");
    expect(() => call(r(), {})).toThrow(/kézzel írt címe.*--force/s);
    expect(readFileSync(file, "utf8")).toBe(before);
  });
  test("--force writes anyway", () => {
    withTitle();
    expect(call(r(), { force: true }).unchanged).toBe(1);
  });
  test("--out is always allowed and leaves the data folder alone", () => {
    const file = withTitle();
    const before = readFileSync(file, "utf8");
    const out = join(work, `out${n}`);
    expect(call(r(), { out }).created).toBe(1);
    expect(existsSync(join(out, "endpoints/mobile/sajat-ertekelesek.yaml"))).toBe(true);
    expect(readFileSync(file, "utf8")).toBe(before);
  });
  test("a data folder without titles is not refused", () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js(`get("${url(PATH)}");`) } }] });
    expect(call(r(), {}).created).toBe(1);
    expect(call(r(), {}).unchanged).toBe(1);
  });
});

describe("cacheRoot", () => {
  test("KRETA_DOCS_CACHE wins, otherwise .cache in the repository", () => {
    expect(cacheRoot({ KRETA_DOCS_CACHE: "D:/x/cache" })).toBe("D:/x/cache");
    expect(cacheRoot({})).toMatch(/[\\/]\.cache$/);
  });
});

describe("guard details", () => {
  const r = () => research({ [KEY]: ep({ code: { o_alpha: ["x.js:1"] } }) });
  const prepare = () => {
    setup({ repos: [{ slug: "alpha", files: { "x.js": js(`get("${url(PATH)}");`) } }] });
    call(r());
    return join(dataDir, "endpoints/mobile/sajat-ertekelesek.yaml");
  };
  test("--out that is the data folder itself does not get around it", () => {
    const file = prepare();
    writeFileSync(file, stringify({ ...parse(readFileSync(file, "utf8")), title: "T" }));
    expect(() => call(r(), { out: join(dataDir, "..", basename(dataDir)) })).toThrow(/kézzel írt címe/);
  });
  test("a broken YAML file is named", () => {
    const file = prepare();
    writeFileSync(file, "title: [unclosed\n");
    expect(() => call(r(), {})).toThrow(/endpoints\/mobile\/sajat-ertekelesek\.yaml/);
  });
});

describe("command line", () => {
  test("--force and --out on import", () => {
    const a = parseArgs(["import", "--force", "--out", "x"]);
    expect([a.force, a.out]).toEqual([true, "x"]);
    expect(parseArgs(["import"]).force).toBe(false);
  });
  test("--group on evidence, and an unknown group is an error", () => {
    expect(parseArgs(["evidence", "--group", "idp"]).group).toBe("idp");
    expect(() => parseArgs(["evidence", "--group", "nope"])).toThrow(/Ismeretlen csoport/);
  });
  test("an option on a command that does not use it is an error", () => {
    expect(() => parseArgs(["fetch", "--group", "idp"])).toThrow(UsageError);
    expect(() => parseArgs(["import", "--group", "idp"])).toThrow(/nem használható/);
    expect(() => parseArgs(["evidence", "--out", "x"])).toThrow(/nem használható/);
    expect(() => parseArgs(["evidence", "--force"])).toThrow(/nem használható/);
    expect(() => parseArgs(["import", "--only", "x"])).toThrow(/nem használható/);
  });
  test("collect evidence --group runs only that group", () => {
    const root = join(import.meta.dir, "..", "..", "..");
    const cache = process.env.KRETA_DOCS_CACHE ?? join(root, ".cache");
    if (!existsSync(join(cache, "repos"))) return;
    const p = Bun.spawnSync(["bun", "run", join(root, "scripts/collect/src/import.ts"), "evidence", "--group", "idp"], { env: { ...process.env, KRETA_DOCS_CACHE: cache } });
    expect(p.exitCode).toBe(0);
    const count = readdirSync(join(root, "data/endpoints/idp")).filter((f) => f.endsWith(".yaml")).length;
    expect(p.stdout.toString()).toContain(`Végpont: ${count},`);
  }, 60_000); // reads every checked-out repository
});
