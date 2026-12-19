import { describe, expect, test } from "bun:test";
import { getData } from "@/lib/data";
import { buildIndex, cleanQuery, hitsIn, search, shareableQuery } from "@/lib/search";
import { endpoint, fixture } from "./fixture";

const ix = buildIndex(getData());
const small = buildIndex(fixture);

test("a pasted address finds its endpoint", () =>
  expect(search(ix, "https://klik123.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek?datumTol=2026-01-01")[0])
    .toBe("mobile/sajat-ertekelesek"));
test("accents and case do not matter", () => {
  expect(search(ix, "ertekeles")).toEqual(search(ix, "Értékelés"));
  expect(search(ix, "OSZTÁLYÁTLAG")[0]).toBe("mobile/sajat-ertekelesek-atlagok-osztalyatlagok");
});
test("an address with a real id finds the {} path", () =>
  expect(search(ix, "/ellenorzo/v3/sajat/HaziFeladatok/123456")[0]).toBe("mobile/sajat-hazifeladatok-id"));
test("nothing found", () => expect(search(ix, "xyzxyz")).toEqual([]));

describe("every endpoint is the best hit for its own address", () => {
  const address = (host: string, path: string) => `${host === "school" ? "klik000000000.e-kreta.hu" : host}${path}`;

  test.each([
    ["with https://", (host: string, path: string) => `https://${address(host, path)}`],
    ["without it", address],
    ["with a query and a fragment", (host: string, path: string) => `https://${address(host, path)}?a=1&b=x/y#z`],
    ["without the host", (_: string, path: string) => path],
    ["in upper case", (host: string, path: string) => address(host, path).toUpperCase()],
    ["with a slash at the end", (host: string, path: string) => `${address(host, path)}/`],
    ["with encoded blanks", (_: string, path: string) => path.replaceAll("{}", "%7B%7D")],
    ["with numbers for blanks", (_: string, path: string) => path.replaceAll("{}", "8842")],
    ["with longer ids for blanks", (_: string, path: string) => path.replaceAll("{}", "8842,TanitasiOra")],
    ["with a variable for blanks", (_: string, path: string) => path.replaceAll("{}", "${tanuloId}")],
    ["with a school code for blanks", (_: string, path: string) => path.replaceAll("{}", "minta-iskola")],
  ])("%s", (_, write) => {
    const missed = getData().endpoints.filter((e) => search(ix, write(e.host, e.path))[0] !== e.id);
    expect(missed.map((e) => e.id)).toEqual([]);
  });
});

describe("an address", () => {
  test("a fixed word is better than a blank, and an id never fits a fixed word", () => {
    expect(search(small, "/ellenorzo/v3/sajat/Lista/Osszes")[0]).toBe("mobile/lista-osszes");
    expect(search(small, "/ellenorzo/v3/sajat/Lista/77")).toEqual(["mobile/lista-id"]);
  });
  test("its last part is enough", () =>
    expect(search(ix, "sajat/HaziFeladatok/123456")[0]).toBe("mobile/sajat-hazifeladatok-id"));
  test("may still be half typed", () =>
    expect(search(ix, "https://klik123.e-kreta.hu/ellenorzo/v3/sajat/Ertek")[0]).toBe("mobile/sajat-ertekelesek"));
  test("its host decides between equal paths, in either order", () => {
    expect(search(small, "https://a.e-kreta.hu/api/v1/Lista")[0]).toBe("teacher/api-v1-lista");
    expect(search(small, "b.ekreta.hu/api/v1/Lista")[0]).toBe("teacher/b-api-v1-lista");
  });
  test("a host alone finds what is on it", () => {
    expect(search(small, "https://idp.e-kreta.hu/")).toEqual(["idp/connect-token"]);
    expect(search(small, "klik123.e-kreta.hu").sort()).toEqual(["mobile/lista", "mobile/lista-id", "mobile/lista-osszes"]);
  });
  test("a host that is not Kréta's does not get in the way", () => {
    for (const host of ["https://localhost:3000", "https://proxy.example", "{base}", "${base}"])
      expect(search(small, `${host}/ellenorzo/v3/sajat/Lista`)[0]).toBe("mobile/lista");
  });
  test("may be copied out of code", () => {
    for (const code of ['"/ellenorzo/v3/sajat/Lista",', "'/ellenorzo/v3/sajat/Lista');", "`${base}/ellenorzo/v3/sajat/Lista`",
      "GET https://klik123.e-kreta.hu/ellenorzo/v3/sajat/Lista", "https://klik123.e-kreta.hu//ellenorzo//v3/sajat/Lista"])
      expect({ code, best: search(small, code)[0] }).toEqual({ code, best: "mobile/lista" });
  });
});

describe("words", () => {
  test("all must match, in any order", () => {
    expect(search(small, "lista sajat osszes")).toEqual(["mobile/lista-osszes"]);
    expect(search(small, "lista xyzxyz")).toEqual([]);
  });
  test("a title is searched too", () => {
    expect(search(small, "belépő")).toEqual(["idp/connect-token"]);
    expect(search(small, "OSZI")).toEqual(["mobile/lista-osszes"]);
  });
  test("accents typed as separate marks are the same", () =>
    expect(search(small, "Őszi".normalize("NFD"))).toEqual(["mobile/lista-osszes"]));
  test("the start of a word is better than its middle, then the more used is better", () => {
    expect(search(small, "lista")[0]).toBe("mobile/lista-id");
    expect(search(ix, "token")[0]).toBe("idp/connect-token");
  });
  test("a capital letter starts a word too", () => {
    const words = buildIndex({ ...fixture, endpoints: [
      endpoint("web/a", "/Feladatsor/x", ["ora", "kek"]), endpoint("web/b", "/x/HaziFeladat/{}"), endpoint("web/c", "/hazifeladat", ["ora"]),
    ] });
    expect(search(words, "feladat")).toEqual(["web/b", "web/a", "web/c"]);
  });
});

describe("a question", () => {
  test("is cut at ? and # word by word", () => {
    expect(search(ix, "ertekelesek?a=1 atlag")).toEqual(search(ix, "ertekelesek atlag"));
    expect(search(ix, "ertekelesek?a=1 atlag")).not.toEqual(search(ix, "ertekelesek"));
    expect(search(ix, "ertekelesek#x atlag")).toEqual(search(ix, "ertekelesek atlag"));
  });
  test("may have small words around what is asked", () => {
    for (const question of ["what is a token?", "Mire való a token?", "mi az a token"])
      expect({ question, found: search(ix, question) }).toEqual({ question, found: search(ix, "token") });
  });
  test("of small words only is still searched", () => expect(search(ix, "is").length).toBeGreaterThan(0));
});

const GRADES = "https://x.e-kreta.hu/ellenorzo/v3/sajat/Ertekelesek";

describe("pasted code", () => {
  test.each([
    ["{{baseUrl}}/ellenorzo/v3/sajat/Ertekelesek"],
    ["$baseUrl/ellenorzo/v3/sajat/Ertekelesek"],
    [`fetch("${GRADES}", {`],
    [`fetch("${GRADES}", { headers: { Authorization: "Bearer abc" } })`],
    [`{ "method": "GET", "url": "${GRADES}" }`],
    [`{url:'${GRADES}',method:'GET'}`],
    [`{"url":"${GRADES.replaceAll("/", "\\/")}"}`],
    [`dio.get("${GRADES}")`],
    [`await dio.get('$base/ellenorzo/v3/sajat/Ertekelesek', options: o);`],
    [`GET ${GRADES} HTTP/1.1`],
    ["GET /ellenorzo/v3/sajat/Ertekelesek?datumTol=2026-01-01 HTTP/1.1\nHost: x.e-kreta.hu"],
    [`curl -H "Authorization: Bearer abc" ${GRADES}`],
    [`curl -H "Accept: application/json" -H "Authorization: Bearer ${"aB3".repeat(700)}" ${GRADES}`],
    [`${GRADES}.json`],
    [`${GRADES}\u200b`],
    [`\u200b${GRADES}\ufeff`],
    [`url=${GRADES}`],
    [`Lásd: „${GRADES}”.`],
    [`<a href=${GRADES}>jegyek</a>`],
    [`${GRADES}, https://idp.e-kreta.hu/connect/token`],
    [`https://anna:titok@x.e-kreta.hu/ellenorzo/v3/sajat/Ertekelesek`],
  ])("%s", (code) => {
    expect(search(ix, code)[0]).toBe("mobile/sajat-ertekelesek");
    expect(search(ix, code)).toEqual(search(ix, GRADES));
  });
  test("<name> stands for an id", () => {
    for (const code of [`${GRADES}/<id>`, `dio.get("${GRADES}/<tanulo id>")`, `${GRADES}/%3Cid%3E`])
      expect({ code, found: search(ix, code) }).toEqual({ code, found: search(ix, `${GRADES}/123`) });
    expect(search(ix, `<b>${GRADES}</b>`)).toEqual(search(ix, GRADES));
  });
  test("a file name in an address stays when the endpoint has it", () =>
    expect(search(ix, "/configuration/ConfigurationDescriptor.json")[0]).toBe("config/configuration-configurationdescriptor-json"));
  test("without an address is searched as words", () => {
    expect(cleanQuery("OraLista sajat/Lista")).toBe("oralista sajat/lista");
    expect(search(small, "és/vagy lista")).toEqual([]);
  });
});

describe("what may stand in the page's address", () => {
  const PRIVATE = /anna|kiss|titok|abc|eyj|123|456|2026|4f1c|bearer|authorization|code|token=/i;

  test.each([
    [`${GRADES}?code=abc&nev=Kiss%20Anna#token=eyJ0`, "/ellenorzo/v3/sajat/Ertekelesek"],
    ["https://anna:titok@x.e-kreta.hu/connect/token", "/connect/token"],
    ["https://anna:ti%2Ftok%3F@x.e-kreta.hu/connect/token", "/connect/token"],
    ["anna:titok@x.e-kreta.hu/connect/token", "/connect/token"],
    ["https://anna:ti?tok@x.e-kreta.hu/connect/token", ""],
    ["https%3A%2F%2Fx.e-kreta.hu%2Fconnect%2Ftoken%3Fcode%3Dabc", "/connect/token"],
    ["https://anna:titok@IDP.e-kreta.hu/connect/token", "IDP.e-kreta.hu/connect/token"],
    ["idp.e-kreta.hu", "idp.e-kreta.hu"],
    ["x.e-kreta.hu", ""],
    ["/connect/token%253Fcode%253Dabc", "/connect/token"],
    ["/connect/token;jsessionid=abc", "/connect/token"],
    ["/connect/token&code=abc", "/connect/token"],
    ["/connect/123456/token/8842123,TanitasiOra/connect", "/connect/{}/token/{}/connect"],
    ["/connect/4f1c2b3a-0d1e-4f5a-8b9c-0d1e2f3a4b5c", "/connect/{}"],
    ["/connect/eyJhbGciOiJIUzI1NiJ9.eyJzdWIi.abc/token", "/connect/{}/token"],
    ["/connect/kJHGfdsaQWERtyuiopLK/kdjfhgkjsdhfgkjhsdfgkj", "/connect/{}/{}"],
    ["/connect/anna/Kiss Anna", "/connect/{}/{}"],
    ["/connect/code=abc/anna@x.hu", "/connect/{}/{}"],
    ["/connect/{Kiss Anna}/${getKiss}/:kissId/<kissId>", "/connect/{}/{}/{}/{}"],
    ["/ellenorzo/v3/sajat/Ertekelesek/123.json", "/ellenorzo/v3/sajat/Ertekelesek/{}"],
    ["/ellenorzo/v3/sajat/Ertekelesek.json", "/ellenorzo/v3/sajat/Ertekelesek.json"],
    ["/ellenorzo/v3/sajat/Ertek", "/ellenorzo/v3/sajat/Ertek"],
    [`curl -H "Authorization: Bearer abc" -u anna:titok ${GRADES}`, "/ellenorzo/v3/sajat/Ertekelesek"],
    ["GET /connect/token?code=abc HTTP/1.1\nAuthorization: Bearer eyJ0\nCookie: id=123", "/connect/token"],
    ["Kiss Anna {{baseUrl}}/connect/token 123", "/connect/token"],
    ["sajat/Ertekelesek/123?code=abc", "sajat/Ertekelesek/{}"],
  ])("%p", (input, shared) => {
    expect(shareableQuery(ix, input)).toBe(shared);
    expect(shared).not.toMatch(PRIVATE);
    expect(shareableQuery(ix, shared)).toBe(shared);
  });

  test("a half typed address never shows the user part or a query", () => {
    const whole = "https://anna:titok@x.e-kreta.hu/connect/token?code=abc#123";
    for (let end = 1; end <= whole.length; end++) expect(shareableQuery(ix, whole.slice(0, end))).not.toMatch(PRIVATE);
  });

  test("words stay, without what follows ?, when the index has all of them", () => {
    expect(shareableQuery(ix, "  Házi  feladat ")).toBe("Házi feladat");
    expect(shareableQuery(ix, "ertekelesek?a=1 atlag")).toBe("ertekelesek atlag");
    expect(shareableQuery(small, "OSZI belépő")).toBe("OSZI belépő");
    for (const input of ["token titok", "Kiss Anna", "HttpClientFactory", "XKQZPWMVBNRTYHGF", "token eyJhbGciOiJIUzI1NiJ9.eyJzdWIi",
      "token anna@x.hu", "code=abc", 'curl -H "Authorization: Bearer abc"'])
      expect({ input, shared: shareableQuery(ix, input) }).toEqual({ input, shared: "" });
  });

  test("the name of every app stays", () => {
    for (const name of [...ix.apps.map((app) => app.name), "e-kreta-hun0r-2.0", "(ÚJ) Kréta API"])
      expect({ name, found: search(ix, shareableQuery(ix, name)) }).toEqual({ name, found: search(ix, name) });
    expect(shareableQuery(ix, "e-kreta-hun0r-2.0")).toBe("e-kreta-hun0r-2.0");
    expect(shareableQuery(ix, "(ÚJ) Kréta API")).toBe("ÚJ) Kréta API");
  });

  test("finds the same endpoint when it is opened", () => {
    const write = [
      (host: string, path: string) => `https://${host}${path.replaceAll("{}", "8842")}?nev=Anna&code=1`,
      (host: string, path: string) => `fetch("https://${host}${path.replaceAll("{}", "4f1c2b3a-0d1e-4f5a-8b9c-0d1e2f3a4b5c")}", {`,
      (_: string, path: string) => `{{baseUrl}}${path}`,
    ];
    for (const e of getData().endpoints)
      for (const way of write) {
        const pasted = way(e.host === "school" ? "klik000000000.e-kreta.hu" : e.host, e.path);
        const shared = shareableQuery(ix, pasted);
        expect({ shared, best: search(ix, shared)[0] }).toEqual({ shared, best: e.id });
      }
  });
});

describe("an app's name", () => {
  test("finds what the app uses", () => {
    expect(search(small, "szurke")).toEqual(["mobile/lista-id"]);
    expect(search(small, "Kréta Óra").sort()).toEqual(["idp/connect-token", "mobile/lista", "mobile/lista-id"]);
    const firka = getData().endpoints.filter((e) => e.usage.some((u) => u.app === "firka")).map((e) => e.id);
    expect(search(ix, "Firka")).toEqual(expect.arrayContaining(firka));
  });
  test("every app is found by its full name, also one that looks like a host", () => {
    for (const [place, { name }] of ix.apps.entries()) {
      const using = ix.endpoints.filter((e) => e.apps.includes(place)).map((e) => e.id);
      expect({ name, missing: using.filter((id) => !search(ix, name).includes(id)) }).toEqual({ name, missing: [] });
    }
    const kretaJs = ix.apps.findIndex(({ name }) => name === "kreta.js");
    expect(search(ix, "kreta.js")).toHaveLength(ix.endpoints.filter((e) => e.apps.includes(kretaJs)).length);
  });
  test("narrows other words", () => expect(search(small, "szurke lista")).toEqual(["mobile/lista-id"]));
  test("gives way to addresses that hold the word", () => {
    const found = search(ix, "naplo").map((id) => ix.endpoints.find((e) => e.id === id)!);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((e) => `${e.path} ${e.title ?? ""}`.toLowerCase().includes("napl"))).toBe(true);
  });
});

describe("odd input", () => {
  test("with nothing to search for finds nothing", () => {
    for (const input of ["", "   ", "/", "//////", "https://", "?", "#", "?a=b", '"'])
      expect({ input, clean: cleanQuery(input), found: search(ix, input) }).toEqual({ input, clean: "", found: [] });
  });
  test("is text, not a pattern", () => {
    for (const input of [".*", "(", "[", "\\", "a{1,9999}", "^/", "$", "%", "%zz", "%E0%A4%A", "\ud800", "\u0000", "__proto__"])
      expect(() => search(ix, input)).not.toThrow();
    expect(search(ix, ".*")).toEqual([]);
  });
  test.each(["/", "a", "{", "%", "a ", "a/", "{}/", "%7B", "é", "?", "https://", "(a+)+$", "\ud83d", "(", "{{", "://", "a@", "@", ",", "\u200b", "ab cd", "/a1"])(
    "10 000 characters of %p do not freeze it", (piece) => {
      const started = performance.now();
      const input = piece.repeat(10_000 / piece.length);
      for (const id of search(ix, input)) hitsIn(ix.endpoints.find((e) => e.id === id)!, input);
      expect(performance.now() - started).toBeLessThan(250);
    });
  test("an address with a very long query is still found", () =>
    expect(search(ix, `https://klik123.e-kreta.hu/connect/token?code=${"x".repeat(10_000)}`)[0]).toBe("idp/connect-token"));
});

describe("cleanQuery", () => {
  test.each([
    ["  Értékelés  OSZTÁLY ", "ertekeles osztaly"],
    ["https://klik123.e-kreta.hu/ellenorzo/V3/Sajat/?a=1#b", "klik123.e-kreta.hu/ellenorzo/v3/sajat"],
    ["/tanulok/{tanuloId}/orak/%7B%7D", "/tanulok/{}/orak/{}"],
  ])("%p", (input, clean) => expect(cleanQuery(input)).toBe(clean));
});

describe("hitsIn", () => {
  const hit = (path: string, input: string, title?: string) => {
    const [entry] = buildIndex({ ...fixture, endpoints: [endpoint("mobile/x", path, [], { title })] }).endpoints;
    const hits = hitsIn(entry!, input);
    return { path: hits.path.map(([a, b]) => path.slice(a, b)), title: hits.title.map(([a, b]) => title!.slice(a, b)) };
  };

  test("marks words where they stand, in the title too", () =>
    expect(hit("/sajat/OraLista", "lista őszi", "Az őszi lista")).toEqual({ path: ["Lista"], title: ["őszi", "lista"] }));
  test("marks the matched part of an address, blanks included", () => {
    expect(hit("/ellenorzo/v3/sajat/Lista/{}", "https://x.e-kreta.hu/ellenorzo/v3/sajat/lista/12").path)
      .toEqual(["/ellenorzo/v3/sajat/Lista/{}"]);
    expect(hit("/ellenorzo/v3/sajat/Lista", "sajat/Lis").path).toEqual(["sajat/Lis"]);
  });
  test("marks the right letters in a title written with separate accents", () => {
    const [entry] = buildIndex({ ...fixture, endpoints: [endpoint("web/x", "/x", [], { title: "Őrző lista".normalize("NFD") })] }).endpoints;
    expect(hitsIn(entry!, "lista").title.map(([a, b]) => entry!.title!.slice(a, b))).toEqual(["lista"]);
  });
  test("joins marks that touch or overlap", () => {
    expect(hit("/OraLista", "oral lista").path).toEqual(["OraLista"]);
    expect(hit("/OraLista", "ora lista").path).toEqual(["OraLista"]);
  });
  test("marks nothing without a match", () => {
    expect(hit("/sajat/Lista", "firka")).toEqual({ path: [], title: [] });
    expect(hit("/sajat/Lista", "")).toEqual({ path: [], title: [] });
  });
});

describe("buildIndex", () => {
  test("comes in the order the list shows: group, most used, address", () =>
    expect(small.endpoints.map((e) => e.id)).toEqual([
      "mobile/lista-id", "mobile/lista", "mobile/lista-osszes", "idp/connect-token",
      "teacher/api-v1-lista", "teacher/b-api-v1-lista",
    ]));
  test("holds only what search and rows need", () =>
    expect(small.endpoints[0]).toEqual({
      id: "mobile/lista-id", path: "/ellenorzo/v3/sajat/Lista/{}", methods: ["GET", "DELETE"],
      effects: ["read", "write"], confidence: "multiple", apps: [1, 0, 2], called: 0,
    }));
  test("lists the apps that use something, by name", () =>
    expect(small.apps.map((a) => a.slug)).toEqual(["kek", "ora", "szurke-ora"]));
  test("counts an app once, however often it is listed", () => {
    const [entry] = buildIndex({ ...fixture, endpoints: [endpoint("web/x", "/x", ["ora", "ora"])] }).endpoints;
    expect(entry!.apps).toEqual([0]);
  });
  test("says nothing of sources where there are none", () =>
    expect(small.endpoints.find((e) => e.id === "mobile/lista-osszes")).not.toHaveProperty("confidence"));
  test("survives the way to the browser", () => expect(JSON.parse(JSON.stringify(ix))).toEqual(ix));
});
