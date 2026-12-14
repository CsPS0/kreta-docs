import { describe, expect, test } from "bun:test";
import { getData } from "@/lib/data";
import { buildIndex, cleanQuery, hitsIn, search } from "@/lib/search";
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
  test.each(["/", "a", "{", "%", "a ", "a/", "{}/", "%7B", "é", "?", "https://", "(a+)+$", "\ud83d"])(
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
      effects: ["read", "write"], confidence: "multiple", apps: [1, 0, 2],
    }));
  test("lists the apps that use something, by name", () =>
    expect(small.apps.map((a) => a.slug)).toEqual(["kek", "ora", "szurke-ora"]));
  test("counts an app once, however often it is listed", () => {
    const [entry] = buildIndex({ ...fixture, endpoints: [endpoint("web/x", "/x", ["ora", "ora"])] }).endpoints;
    expect(entry!.apps).toEqual([0]);
  });
  test("survives the way to the browser", () => expect(JSON.parse(JSON.stringify(ix))).toEqual(ix));
});
