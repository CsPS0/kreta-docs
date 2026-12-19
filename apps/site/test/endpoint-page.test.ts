import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { App, Dataset, Endpoint, FieldList, Operation, Source, Usage } from "@kreta-docs/schema";
import { EndpointPage } from "@/components/EndpointPage";
import { dataRoot, getData } from "@/lib/data";
import { endpointMetadata } from "@/lib/endpoint-metadata";
import { GROUPS, loginOf } from "@/lib/groups";
import { evidenceUrl } from "@/lib/repo-link";
import { builtPage, builtRoutes } from "./built";
import { endpoint, fixture, operation } from "./fixture";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const github: App = { ...fixture.apps[0]!, url: "https://github.com/a/ora", commit: COMMIT };
const codeberg: App = { ...fixture.apps[1]!, url: "https://codeberg.org/a/kek", commit: COMMIT };

const source: Source = {
  slug: "leiras", name: "Régi leírás", url: "https://github.com/a/leiras", license: null, readOn: "2026-12-13",
  family: "leiras", covers: "A lista.", era: "current",
};
const lists: FieldList[] = [
  { name: "Lap", fields: [{ name: "Sorok", type: "Sor[]" }, { name: "Db", type: "integer" }], sample: { Sorok: [{ Nev: "Minta Márta" }], Db: 1 } },
  { name: "Sor", fields: [{ name: "Nev", type: "string?", note: "A tanuló `neve`." }, { name: "Elozo", type: "Sor?" }], sample: { Nev: "Minta Márta" } },
];
const data: Dataset = { ...fixture, apps: [github, codeberg, { ...github, slug: "szurke-ora", name: "Szürke" }], sources: [source], fields: lists };

const usage = (app: string, state: Usage["state"], over: Partial<Usage> = {}): Usage =>
  ({ app, method: "unknown", state, evidence: [{ file: "src/api.ts", line: 7 }], ...over });

const htmlOf = (e: Endpoint, ds: Dataset = data) => renderToStaticMarkup(createElement(EndpointPage, { endpoint: e, data: ds }));
const read = (html: string) =>
  html.replace(/<wbr\/?>/g, "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/ ([.,:)])/g, "$1");
const textOf = (e: Endpoint, ds?: Dataset) => read(htmlOf(e, ds));
const headingsOf = (html: string) => [...html.matchAll(/<h([1-4])[^>]*>(.*?)<\/h\1>/g)].map((m) => read(m[2]!).trim());
const count = (text: string, part: string) => text.split(part).length - 1;

const x = (over: Partial<Endpoint> = {}) => endpoint("mobile/x", "/ellenorzo/v3/sajat/Lista/{}", [], over);

describe("operations", () => {
  test("an endpoint with two methods shows two operation blocks", () => {
    const html = htmlOf(x({ operations: [operation("GET", "read"), operation("DELETE", "write")] }));
    expect(headingsOf(html).filter((h) => h.includes("Kérés és válasz"))).toEqual(["GET Kérés és válasz", "DELETE Kérés és válasz"]);
    expect(read(html)).toContain("módosítás");
  });

  test("an endpoint with nothing known says so for method, parameters and answer", () => {
    const html = htmlOf(x({ operations: [operation("unknown", "unknown")] }));
    for (const heading of ["Módszer", "Paraméterek", "Válasz"])
      expect(read(html)).toContain(`${heading} Nem ismert.`);
    expect(count(read(html), "Nem ismert.")).toBe(3);
    expect(read(html)).toContain("Ehhez a végponthoz még nem készült leírás.");
    expect(read(html)).toContain("hatása nem ismert");
    for (const absent of ["Minta, kitalált adatokkal", "Hibák", "Amire figyelni kell", "Források", "Az oldal következtetése", "A válasz mezői"])
      expect(read(html)).not.toContain(absent);
  });

  test("parameters show where they go and whether they are needed", () => {
    const text = textOf(x({ operations: [{ ...operation("GET", "read"), params: [
      { name: "datumTol", in: "query", required: false, note: "Az első nap." },
      { name: "id", in: "path", required: true },
      { name: "X-Key", in: "header", required: "unknown" },
      { name: "kod", in: "body", required: "unknown" },
    ] }] }));
    expect(text).toMatch(/datumTol .*lekérdezés .*nem .*Az első nap\./);
    expect(text).toMatch(/id .*útvonal .*igen/);
    expect(text).toMatch(/X-Key .*fejléc .*nem ismert .*kod .*törzs/);
  });

  test("no parameter means something only where a call was seen", () => {
    const get = { operations: [operation("GET", "read")] };
    expect(textOf(x({ ...get, usage: [usage("ora", "called", { method: "GET" })] }))).toContain("Nincs ismert paramétere.");
    for (const u of [usage("ora", "unchecked", { method: "GET" }), usage("ora", "called", { method: "POST" })])
      expect(textOf(x({ ...get, usage: [u] }))).toContain("Paraméterek Nem ismert.");
  });

  test("where nobody is known to call it, there may be more than the parts of its path", () => {
    const MORE = "További paramétere nem ismert.";
    const inPath = { name: "id", in: "path", required: true } as const;
    const inQuery = { name: "datumTol", in: "query", required: false } as const;
    const called = [usage("ora", "called", { method: "GET" })];
    const textWith = (params: Operation["params"], u: Usage[] = []) =>
      textOf(x({ operations: [{ ...operation("GET", "read"), params }], usage: u }));
    expect(textWith([inPath])).toContain(MORE);
    expect(textWith([inPath, inQuery])).not.toContain(MORE);
    expect(textWith([])).not.toContain(MORE);
    expect(textWith([inPath], called)).not.toContain(MORE);
  });

  test("a parameter named after a field list is no parameter itself, but the fields of that list", () => {
    const grid: Operation["params"][number] = { name: "Sor", in: "query", required: "unknown", note: "Lásd a Sor listát." };
    const htmlWith = (params: Operation["params"]) => htmlOf(x({ operations: [{ ...operation("GET", "read"), params, response: "Lap" }] }));
    const params = (html: string) => html.slice(html.indexOf("Paraméterek"), html.indexOf("A válasz mezői"));
    const both = params(htmlWith([{ name: "id", in: "path", required: true }, grid]));
    expect(read(both)).toMatch(/id .*Közös rácsparaméterek .*lekérdezés.* Nev /);
    expect(read(both)).not.toMatch(/Sor .*nem ismert/);
    expect(count(both, "<tbody")).toBe(2);
    expect(count(params(htmlWith([grid])), "<tbody")).toBe(1);
  });

  test("the samples of several methods have different names for screen readers", () => {
    const names = (...methods: ("GET" | "POST")[]) =>
      [...htmlOf(x({ operations: methods.map((m) => ({ ...operation(m, "read"), response: "Sor" })) })).matchAll(/aria-label="(Minta[^"]*)"/g)].map((m) => m[1]);
    expect(names("GET")).toEqual(["Minta"]);
    expect(names("GET", "POST")).toEqual(["Minta (GET)", "Minta (POST)"]);
  });

  test("errors and what is known about the answer are shown", () => {
    const text = textOf(x({ operations: [{ ...operation("GET", "read"), responseNote: "HTML oldal.", errors: ["403: nincs joga."] }] }));
    expect(text).toContain("Válasz HTML oldal.");
    expect(text).toContain("Hibák 403: nincs joga.");
  });
});

describe("answer fields", () => {
  const html = htmlOf(x({ operations: [{ ...operation("GET", "read"), response: "Lap[]" }] }));

  test("a nested list is an own table, linked from the type", () => {
    expect(html).toMatch(/<a [^>]*href="#get-Sor"/);
    expect(count(html, 'id="get-Sor"')).toBe(1);
  });

  test("a list that holds itself is shown once", () => expect(count(html, "<tbody")).toBe(2));

  test("types are in words", () => {
    expect(read(html)).toContain("egész szám");
    expect(read(html)).toContain("szöveg, lehet üres");
    expect(read(html)).toMatch(/lista \( ?Sor\)/);
  });

  test("the sample is a list when the answer is one, and says that it is invented", () => {
    expect(headingsOf(html)).toContain("Minta, kitalált adatokkal");
    const sample = /<pre[^>]*>(.*?)<\/pre>/s.exec(html)![1]!.replace(/<[^>]*>/g, "").replaceAll("&quot;", '"');
    expect(JSON.parse(sample)).toEqual([lists[0]!.sample]);
  });

  test("code in a text is set as code", () => expect(html).toMatch(/A tanuló <code[^>]*>neve<\/code>\./));

  test("a field list that does not exist stops the build", () =>
    expect(() => htmlOf(x({ operations: [{ ...operation("GET", "read"), response: "Nincs" }] }))).toThrow("Nincs"));
});

describe("why", () => {
  test("our reading is called that", () => {
    const text = textOf(x({ why: { text: "Ebből készül a lista.", origin: "our-reading" } }));
    expect(text).toContain("Az oldal következtetése");
    expect(text).not.toContain("A szerző szerint");
  });

  test("what an author says links to where", () => {
    const html = htmlOf(x({ why: { text: "Gyorsabb.", origin: "author", link: "https://example.org/miert" } }));
    expect(read(html)).toContain("A szerző szerint");
    expect(html).toMatch(/<a [^>]*href="https:\/\/example\.org\/miert"[^>]*rel="noreferrer"|<a [^>]*rel="noreferrer"[^>]*href="https:\/\/example\.org\/miert"/);
  });

  test("an app may have a reason of its own", () => {
    const why = { text: "Értesítéshez kell.", origin: "our-reading" } as const;
    expect(textOf(x({ usage: [usage("ora", "called", { why })] }))).toContain("Az oldal következtetése: Értesítéshez kell.");
  });

  test("an unknown reason is not called a reading of ours", () => {
    const text = textOf(x({ why: { text: "Nem ismert, mire használják.", origin: "our-reading" } }));
    expect(text).toContain("Nem ismert, mire használják.");
    expect(text).not.toContain("Az oldal következtetése");
  });
});

test("the line under the labels says whether a real account tried the endpoint", () => {
  const used = { usage: [usage("ora", "called")] };
  const read = { ...data, apps: data.apps.map((a) => ({ ...a, lastActive: "2026-12-12" })) };
  expect(textOf(x(used), read)).toContain("Valódi fiókkal nincs kipróbálva.");
  const tried = textOf(x({ ...used, verified: { date: "2026-12-19", accounts: 1 } }), read);
  expect(tried).toContain("Valódi fiókkal kipróbálva: 2026. december 19. (fiók: 1).");
  expect(tried).not.toContain("nincs kipróbálva");
});

describe("apps", () => {
  const NOBODY = "Egyik átnézett alkalmazás kódjában sem szerepel";

  test("an endpoint that no code holds says so", () => {
    expect(textOf(x())).toContain(NOBODY);
    expect(textOf(x({ usage: [usage("ora", "docs-only")] }))).toContain(NOBODY);
    expect(textOf(x({ usage: [usage("ora", "docs-only")] }))).toContain("Csak a leírásukban szerepel (1)");
    for (const state of ["called", "defined-only", "unchecked"] as const)
      expect(textOf(x({ usage: [usage("ora", state)] }))).not.toContain(NOBODY);
  });

  test("are grouped by state, with counts", () => {
    const html = htmlOf(x({ usage: [usage("ora", "unchecked"), usage("kek", "called", { how: "Listát rajzol.", method: "POST" }), usage("szurke-ora", "defined-only")] }));
    expect(headingsOf(html).filter((h) => /\(\d+\)$/.test(h))).toEqual([
      "Hívják (1)", "Benne van a kódjukban, de még nincs átnézve, hogyan hívják (1)", "Benne van, de nem hívják (1)",
    ]);
    expect(read(html)).toMatch(/Kék .*POST .*Listát rajzol\. .*api\.ts:7/);
    expect(html).toContain('href="/alkalmazasok/kek"');
  });

  const many = (n: number): Dataset => ({ ...data, apps: Array.from({ length: n }, (_, i) => ({ ...github, slug: `a${i}`, name: `App ${i}` })) });
  const usedBy = (n: number) => x({ usage: Array.from({ length: n }, (_, i) => usage(`a${i}`, "called")) });

  test("more than eight fold, without a script", () => {
    expect(htmlOf(usedBy(8), many(8))).not.toContain("<details");
    const html = htmlOf(usedBy(11), many(11));
    expect(read(html)).toContain("További 3 projekt");
    const folded = /<details.*<\/details>/s.exec(html)![0];
    expect(count(folded, "/alkalmazasok/")).toBe(3);
    expect(count(html, "/alkalmazasok/")).toBe(11);
  });

  describe("with several methods", () => {
    const twice = (app: string, state: Usage["state"] = "called"): Usage[] => [usage(app, state, { method: "POST" }), usage(app, state, { method: "GET" })];
    const rowsOf = (html: string) => [...html.matchAll(/<tr role="row" class="border-b.*?<\/tr>/gs)].map((m) => m[0]);

    test("count once, with one name and a row for each method", () => {
      const html = htmlOf(x({ usage: [...twice("ora"), usage("kek", "called", { method: "GET" })] }));
      expect(headingsOf(html)).toContain("Hívják (2)");
      expect(count(html, 'href="/alkalmazasok/ora"')).toBe(1);
      const rows = rowsOf(html);
      expect(rows.map((r) => [/alkalmazasok\/(\w+)/.exec(r)?.[1], /rowSpan="(\d)"/i.exec(r)?.[1], /GET|POST/.exec(read(r))![0]])).toEqual([
        ["kek", undefined, "GET"], ["ora", "2", "GET"], [undefined, undefined, "POST"],
      ]);
      // no line inside a project on phones, where the rows are blocks
      expect(rows.map((r) => r.includes("max-sm:border-b-0"))).toEqual([false, true, false]);
    });

    test("stand together also when another project has the same name", () => {
      const ds = { ...data, apps: [github, { ...codeberg, name: github.name }] };
      const html = htmlOf(x({ usage: [usage("ora", "called", { method: "GET" }), usage("kek", "called", { method: "GET" }), usage("ora", "called", { method: "POST" })] }), ds);
      expect(headingsOf(html)).toContain("Hívják (2)");
      expect(count(html, "/alkalmazasok/")).toBe(2);
    });

    test("count in every state they have", () => {
      const html = htmlOf(x({ usage: [usage("ora", "called", { method: "GET" }), usage("ora", "defined-only", { method: "POST" })] }));
      expect(headingsOf(html).filter((h) => /\(\d+\)$/.test(h))).toEqual(["Hívják (1)", "Benne van, de nem hívják (1)"]);
    });

    test("fold by project, never in the middle of one", () => {
      const all = x({ usage: Array.from({ length: 9 }, (_, i) => twice(`a${i}`)).flat() });
      const html = htmlOf(all, many(9));
      expect(headingsOf(html)).toContain("Hívják (9)");
      expect(read(html)).toContain("További 1 projekt");
      const folded = /<details.*<\/details>/s.exec(html)![0];
      expect(rowsOf(folded)).toHaveLength(2);
      expect(rowsOf(html)).toHaveLength(18);
    });
  });

  test("a method is shown only where it is known", () => {
    const html = htmlOf(x({ usage: [usage("ora", "called", { method: "PUT" }), usage("kek", "called")] }));
    const table = html.slice(html.indexOf("Hívják (2)"));
    expect(table).toContain("PUT");
    expect(table).not.toContain("módszer nem ismert");
    expect(htmlOf(x({ usage: [usage("ora", "called")] }))).not.toContain("Módszer");
  });

  test("what only a description holds is not called code or use", () => {
    const html = htmlOf(x({ usage: [usage("ora", "docs-only", { how: "Felsorolja." })] }));
    expect(read(html)).toContain("Hol a leírásban");
    expect(read(html)).toContain("Megjegyzés");
    for (const wrong of ["Hol a kódban", "Mire használja"]) expect(read(html)).not.toContain(wrong);
    expect(textOf(x({ usage: [usage("ora", "called", { how: "Felsorolja." })] }))).toMatch(/Mire használja .*Hol a kódban/);
  });

  test("files of one project that share a name have their folder too", () => {
    const at = (...files: string[]) => files.map((file) => ({ file, line: 7 }));
    const html = htmlOf(x({ usage: [
      usage("ora", "called", { evidence: at("src/a/api.ts", "src/b/api.ts", "src/b/ui.ts") }), usage("kek", "called", { evidence: at("x/api.ts") }),
    ] }));
    const names = [...html.matchAll(/<a [^>]*title="[^"]*sor"[^>]*>(.*?)<\/a>/g)].map((m) => read(m[1]!).trim());
    expect(names).toEqual(["api.ts:7", "a/api.ts:7", "b/api.ts:7", "ui.ts:7"]);
  });

  test("a missing app or source stops the build", () => {
    expect(() => htmlOf(x({ usage: [usage("nincs-ilyen", "called")] }))).toThrow("nincs-ilyen");
    expect(() => htmlOf(x({ sources: ["nincs-forras"] }))).toThrow("nincs-forras");
  });
});

describe("evidence", () => {
  const e = { file: "src/[id]/fő #1.ts", line: 12 };
  test("on GitHub", () =>
    expect(evidenceUrl(github, e)).toBe(`https://github.com/a/ora/blob/${COMMIT}/src/%5Bid%5D/f%C5%91%20%231.ts#L12`));
  test("on Codeberg", () =>
    expect(evidenceUrl(codeberg, { file: "src/a.rs", line: 3 })).toBe(`https://codeberg.org/a/kek/src/commit/${COMMIT}/src/a.rs#L3`));
  test("a line of Markdown on GitHub is in its plain text, as the drawn page has no lines", () => {
    const doc = { file: "docs/API.md", line: 68 };
    expect(evidenceUrl(github, doc)).toBe(`https://github.com/a/ora/blob/${COMMIT}/docs/API.md?plain=1#L68`);
    expect(evidenceUrl(codeberg, doc)).toBe(`https://codeberg.org/a/kek/src/commit/${COMMIT}/docs/API.md#L68`);
  });
  test("on a page", () =>
    expect(evidenceUrl(github, { url: "https://example.org/x", readOn: "2026-12-13" })).toBe("https://example.org/x"));
  test("only over https", () => {
    for (const url of ["javascript://github.com/a/b", "http://github.com/a/b"]) expect(() => evidenceUrl({ ...github, url }, e)).toThrow("https");
  });
  test("on a host whose addresses we do not know stops the build", () =>
    expect(() => evidenceUrl({ ...github, url: "https://gitlab.com/a/b" }, e)).toThrow("gitlab.com"));
});

describe("address", () => {
  test("an assumed one is called that, with the reason", () => {
    const text = textOf(x({ address: "assumed", addressNote: "A gép neve hiányzik." }));
    expect(text).toContain("A cím nincs megerősítve.");
    expect(text).toContain("A gép neve hiányzik.");
    expect(textOf(x())).not.toContain("feltételezés");
  });

  test("code in the note has the board's colours, and code elsewhere the paper's", () => {
    const html = htmlOf(x({ addressNote: "A `gep` neve.", summary: "A `lista` eleme." }));
    expect(/<code class="([^"]*)">gep/.exec(html)![1]!.split(" ")).toContain("bg-board-well");
    expect(/<code class="([^"]*)">gep/.exec(html)![1]!.split(" ")).not.toContain("bg-sheet");
    expect(/<code class="([^"]*)">lista/.exec(html)![1]!.split(" ")).toContain("bg-sheet");
  });

  test("the blanks have the names of the parameters, also in the copied address", () => {
    const params = [{ name: "beadas", in: "path", required: true } as const];
    const html = htmlOf(x({ operations: [{ ...operation("GET", "read"), params }] }));
    expect(/<dl.*<\/dl>/s.exec(html)![0]).toContain(">beadas<");
    expect(builtPage("/vegpontok/eadmin/ugy-alkalmazott-id-id"))
      .toContain("https://eugyintezes.e-kreta.hu/api/v1/ugy/alkalmazott/{ugyId}/{kretaAzonosito}");
  });

  test("the last fixed part names an endpoint without a title", () => {
    expect(headingsOf(htmlOf(x()))[0]).toBe("Lista");
    expect(headingsOf(htmlOf(x({ title: "Egy elem" })))[0]).toBe("Egy elem");
  });
});

test("sources are listed with a link", () => {
  const html = htmlOf(x({ sources: ["leiras"] }));
  expect(html).toContain('href="https://github.com/a/leiras"');
  expect(read(html)).toContain("Régi leírás");
});

test("parent and children are one step away", () => {
  const parent = data.endpoints.find((e) => e.id === "mobile/lista")!;
  const html = htmlOf(parent);
  expect(headingsOf(html)).toContain("Egy lépéssel arrébb");
  expect([...html.matchAll(/href="\/vegpontok\/([^"?]+)"/g)].map((m) => m[1])).toEqual(["mobile/lista-id", "mobile/lista-osszes"]);
  expect(headingsOf(htmlOf(data.endpoints.find((e) => e.id === "idp/connect-token")!))).not.toContain("Egy lépéssel arrébb");
});

test("more relatives than eight are counted, with a way to the group", () => {
  const family = (n: number): Endpoint[] => [
    endpoint("mobile/x", "/a/Lista"), ...Array.from({ length: n }, (_, i) => endpoint(`mobile/x-${i}`, `/a/Lista/${i}`)),
  ];
  const near = (n: number) => {
    const html = htmlOf(family(n)[0]!, { ...data, endpoints: family(n) });
    return html.slice(html.indexOf("Egy lépéssel arrébb"));
  };
  expect(read(near(8))).not.toContain("További");
  expect(near(8)).not.toContain("csoport=");
  expect(count(near(11), 'href="/vegpontok/mobile/')).toBe(8);
  expect(read(near(11))).toContain("További 3 rokon végpont");
  expect(near(11)).toContain('href="/vegpontok?csoport=mobile"');
});

test("how many sources there are is said only where there is one", () => {
  const alone = { ...data, endpoints: [] };
  expect(textOf(x(), alone)).not.toContain("forrás");
  expect(textOf(x({ usage: [usage("ora", "called")] }), alone)).toContain("egy forrás");
  expect(textOf(x({ sources: ["leiras"] }), alone)).toContain("egy forrás");
  expect(textOf(x({ verified: { date: "2026-12-13", accounts: 1 } }), alone)).toContain("ellenőrzött");
});

describe("login", () => {
  test("a group whose clients show it has one sentence, with a way to the login page", () => {
    const html = htmlOf(x({ operations: [operation("GET", "read"), operation("DELETE", "write")] }));
    expect(count(read(html), "Authorization: Bearer")).toBe(1);
    expect(count(html, 'href="/bejelentkezes"')).toBe(1);
  });

  test("a group where it cannot be shown has none", () => {
    const html = htmlOf(endpoint("global/x", "/x"));
    expect(html).not.toContain('href="/bejelentkezes"');
  });

  test("the endpoints that are left out exist, in the group that leaves them out", () => {
    const { endpoints } = getData();
    const without = Object.entries(GROUPS).flatMap(([group, { login }]) => (login?.except ?? []).map((id) => ({ group, id })));
    expect(without.length).toBeGreaterThan(0);
    for (const { group, id } of without) {
      const e = endpoints.find((other) => other.id === id);
      expect({ id, group: e?.group as string }).toEqual({ id, group });
      expect(loginOf(e!)).toBeUndefined();
    }
  });
});

test("text from the data appears as text", () => {
  const bad = "<script>alert(1)</script>";
  const evil: Endpoint = x({
    path: `/${bad}`, title: bad, summary: bad, addressNote: bad, quirks: [bad], why: { text: bad, origin: "our-reading" },
    operations: [{ ...operation("GET", "read"), params: [{ name: bad, in: "query", required: false, note: bad }], response: "Rossz", responseNote: bad, errors: [bad] }],
    usage: [usage("ora", "called", { how: bad, why: { text: bad, origin: "our-reading" }, evidence: [{ file: bad, line: 1 }] })],
    sources: ["leiras"],
  });
  const html = htmlOf(evil, {
    ...data, apps: [{ ...github, name: bad, repo: bad }], sources: [{ ...source, name: bad, covers: bad }],
    fields: [{ name: "Rossz", fields: [{ name: bad, type: "string", note: bad }], sample: { [bad]: bad } }],
  });
  expect(html).not.toContain("<script");
  expect(count(html, "&lt;script&gt;alert(1)&lt;/script&gt;")).toBeGreaterThanOrEqual(16);
});

describe("title and description for search engines", () => {
  test("hold the method and the path", () => {
    const { title, description } = endpointMetadata(x({ title: "Egy elem", summary: "A `lista` egy eleme: https://x.hu/a." }));
    expect(title).toBe("Egy elem (GET /ellenorzo/v3/sajat/Lista/{})");
    expect(description).toBe("A lista egy eleme: x.hu/a.");
  });
  test("an unknown method is left out, and the path stands in for a summary", () => {
    const { title, description } = endpointMetadata(x({ operations: [operation("unknown", "unknown")] }));
    expect(title).toBe("Lista (/ellenorzo/v3/sajat/Lista/{})");
    expect(description).toContain("{iskola}.e-kreta.hu/ellenorzo/v3/sajat/Lista/{}");
  });
});

describe("built pages", () => {
  const { endpoints } = getData();
  const STATES = [
    ["called", "Hívják"],
    ["unchecked", "Benne van a kódjukban, de még nincs átnézve, hogyan hívják"],
    ["defined-only", "Benne van, de nem hívják"],
    ["docs-only", "Csak a leírásukban szerepel"],
  ] as const;

  test("there is one for every endpoint file", () => {
    const files = readdirSync(`${dataRoot(process.env, process.cwd())}/endpoints`, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".yaml"));
    expect(builtRoutes().filter((r) => r.startsWith("/vegpontok/"))).toHaveLength(files.length);
  });

  // One test each: the first read of hundreds of new files can be slow on Windows.
  test.each(endpoints.map((e) => [e.id, e] as const))("%s has its operations and projects, counted once each, and no id twice", (id, e) => {
    const html = builtPage(`/vegpontok/${id}`);
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    const apps = new Set([...main.matchAll(/href="\/alkalmazasok\/([^"]+)"/g)].map((m) => m[1]!));
    expect(count(main, "Kérés és válasz")).toBe(e.operations.length);
    expect([...apps].sort()).toEqual([...new Set(e.usage.map((u) => u.app))].sort());
    expect(main.includes("még nem készült leírás")).toBe(e.summary === undefined);
    expect(main.includes("A cím nincs megerősítve.")).toBe(e.address === "assumed");
    const ids = [...main.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual([...new Set(ids)]);

    const plain = main.replaceAll("<!-- -->", "");
    for (const [state, heading] of STATES) {
      const projects = new Set(e.usage.filter((u) => u.state === state).map((u) => u.app)).size;
      const at = plain.indexOf(`>${heading} (`);
      const section = at < 0 ? "" : plain.slice(at, plain.indexOf("</section>", at));
      expect({
        state,
        counted: Number(/\((\d+)\)/.exec(section)?.[1] ?? 0),
        named: count(section, 'href="/alkalmazasok/'),
        folded: Number(/További (\d+) projekt/.exec(section)?.[1] ?? 0),
      }).toEqual({ state, counted: projects, named: projects, folded: Math.max(0, projects - 8) });
    }
  });
});
