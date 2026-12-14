import { describe, expect, test } from "bun:test";
import type { Usage } from "@kreta-docs/schema";
import { agree, compare, compareData, readChoice, TOO_MANY, writeChoice, type CompareRow } from "@/lib/compare";
import { endpoint, fixture, operation } from "./fixture";

const usage = (app: string, state: Usage["state"], method: Usage["method"] = "unknown"): Usage => ({ app, method, state, evidence: [] });
/** Every cell in short: "called", "GET called + DELETE docs-only", or "-". */
const inShort = ({ cells }: CompareRow) =>
  cells.map((uses) => uses.map(({ method, state }) => (method ? `${method} ${state}` : state)).join(" + ") || "-");
const apps = ["a", "b", "c", "d", "e", "f", "g"].map((slug) => ({ ...fixture.apps[0]!, slug, name: slug.toUpperCase() }));
const ds = {
  ...fixture,
  apps,
  endpoints: [
    endpoint("idp/token", "/connect/token", [], { usage: [usage("a", "called"), usage("b", "unchecked")] }),
    endpoint("mobile/jegyek", "/Jegyek", [], { usage: [usage("b", "docs-only")] }),
    endpoint("mobile/hetek", "/Hetek", [], { usage: [usage("c", "called")] }),
    endpoint("web/senki", "/Senki"),
  ],
};

describe("compare", () => {
  test("has only endpoints that at least one chosen app has", () => {
    expect(compare(ds, ["a", "b"]).map((row) => row.endpoint)).toEqual(["idp/token", "mobile/jegyek"]);
    expect(compare(ds, ["d"])).toEqual([]);
    expect(compare(ds, [])).toEqual([]);
  });

  test("has the states in the order of the chosen apps", () => {
    expect(compare(ds, ["b", "c", "a"]).map((row) => [row.endpoint, ...inShort(row)])).toEqual([
      ["idp/token", "unchecked", "-", "called"],
      ["mobile/jegyek", "docs-only", "-", "-"],
      ["mobile/hetek", "-", "called", "-"],
    ]);
  });

  test("ignores an unknown app, and one that is named twice", () => {
    expect(compare(ds, ["nincs-ilyen", "a", "b"])).toEqual(compare(ds, ["a", "b"]));
    expect(compare(ds, ["a", "b", "a"])).toEqual(compare(ds, ["a", "b"]));
    expect(compare(ds, ["a", "b", "c", "d", "e", "f", "nincs-ilyen", "a"])[0]!.cells).toHaveLength(6);
  });

  test("refuses a seventh app", () => {
    expect(compare(ds, ["a", "b", "c", "d", "e", "f"])).toHaveLength(3);
    expect(() => compare(ds, ["a", "b", "c", "d", "e", "f", "g"])).toThrow("Legfeljebb 6 alkalmazás hasonlítható össze");
    expect(TOO_MANY).toBe("Legfeljebb 6 alkalmazás hasonlítható össze");
  });

  test("says the most about an app that uses an endpoint in several ways", () => {
    const twice = (...states: Usage["state"][]) =>
      inShort(compare({ ...ds, endpoints: [endpoint("web/x", "/x", [], { usage: states.map((s) => usage("a", s)) })] }, ["a"])[0]!);
    expect(twice("unchecked", "called")).toEqual(["called"]);
    expect(twice("docs-only", "defined-only")).toEqual(["defined-only"]);
    expect(twice("defined-only", "unchecked")).toEqual(["unchecked"]);
  });
});

describe("an endpoint with more than one method", () => {
  const rowOf = (methods: Usage["method"][], ...uses: Usage[]) => compare(
    { ...ds, endpoints: [endpoint("web/x", "/x", [], { operations: methods.map((m) => operation(m, "unknown")), usage: uses })] }, ["a", "b"],
  )[0]!;

  test("names each method an app uses, in the same order for every app", () => {
    const row = rowOf(["GET", "POST", "DELETE"],
      usage("a", "called", "DELETE"), usage("a", "defined-only", "GET"), usage("b", "called", "GET"), usage("b", "called", "DELETE"));
    expect(inShort(row)).toEqual(["GET defined-only + DELETE called", "GET called + DELETE called"]);
    expect(agree(row)).toBe(false);
  });

  test("does not count apps as equal that use different methods", () => {
    expect(agree(rowOf(["POST", "DELETE"], usage("a", "called", "DELETE"), usage("b", "called", "POST"), usage("b", "called", "DELETE")))).toBe(false);
    expect(agree(rowOf(["POST", "DELETE"], usage("a", "called", "DELETE"), usage("b", "called", "POST")))).toBe(false);
    expect(agree(rowOf(["POST", "DELETE"], usage("a", "called", "DELETE"), usage("b", "called", "DELETE")))).toBe(true);
    expect(agree(rowOf(["POST", "DELETE"], usage("a", "called", "DELETE"), usage("b", "called")))).toBe(false);
  });

  test("is also one whose second method only an app names", () =>
    expect(inShort(rowOf(["POST"], usage("a", "called", "GET"), usage("b", "called", "POST")))).toEqual(["GET called", "POST called"]));

  test("is not one with a single method that is not known for every app: no cell names a method", () => {
    const row = rowOf(["GET"], usage("a", "called", "GET"), usage("b", "called"));
    expect(inShort(row)).toEqual(["called", "called"]);
    expect(agree(row)).toBe(true);
  });
});

test("rows agree only when every cell is the same", () => {
  expect(agree({ endpoint: "x", cells: [[{ state: "called" }], [{ state: "called" }]] })).toBe(true);
  expect(agree({ endpoint: "x", cells: [[{ state: "called" }], [{ state: "unchecked" }]] })).toBe(false);
  expect(agree({ endpoint: "x", cells: [[{ state: "called" }], []] })).toBe(false);
});

describe("what travels to the browser", () => {
  const data = compareData(fixture);

  test("gives the same comparison as the whole data, in the order of the endpoint list", () => {
    const rows = compare(data, ["kek", "ora"]);
    expect(rows.map((row) => row.endpoint)).toEqual(["mobile/lista-id", "mobile/lista", "idp/connect-token", "teacher/api-v1-lista"]);
    const byId = (a: { endpoint: string }, b: { endpoint: string }) => a.endpoint.localeCompare(b.endpoint);
    expect(rows.toSorted(byId)).toEqual(compare(fixture, ["kek", "ora"]).toSorted(byId));
  });

  test("knows how many endpoints each app has, also when it has none", () =>
    expect(data.apps.map(({ slug, endpoints }) => [slug, endpoints])).toEqual([["kek", 3], ["ora", 3], ["never-used", 0], ["szurke-ora", 1]]));
});

describe("the choice in the address", () => {
  const known = ["firka", "folio", "pala", "ora"].map((slug) => ({ slug }));

  test("starts with Firka, Folio and Pala", () =>
    expect(readChoice("", known)).toEqual({ apps: ["firka", "folio", "pala"], onlyDifferent: false }));

  test("keeps the order, and leaves out unknown and repeated names", () =>
    expect(readChoice("?app=pala,nincs-ilyen,firka,pala,", known).apps).toEqual(["pala", "firka"]));

  test("is empty when the last app was taken away", () => expect(readChoice("?app=", known).apps).toEqual([]));

  test("comes back as it was written", () => {
    for (const choice of [
      { apps: [], onlyDifferent: false },
      { apps: ["ora", "pala"], onlyDifferent: true },
    ]) expect(readChoice(writeChoice(choice), known)).toEqual(choice);
    expect(writeChoice({ apps: ["ora", "pala"], onlyDifferent: false })).toBe("?app=ora,pala");
  });
});
