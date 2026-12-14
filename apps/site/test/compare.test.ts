import { describe, expect, test } from "bun:test";
import type { Usage } from "@kreta-docs/schema";
import { agree, compare, compareData, readChoice, TOO_MANY, writeChoice } from "@/lib/compare";
import { endpoint, fixture } from "./fixture";

const usage = (app: string, state: Usage["state"]): Usage => ({ app, method: "unknown", state, evidence: [] });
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
    expect(compare(ds, ["a", "b"])[0]!.states).toEqual(["called", "unchecked"]);
    expect(compare(ds, ["b", "c", "a"])).toEqual([
      { endpoint: "idp/token", states: ["unchecked", null, "called"] },
      { endpoint: "mobile/jegyek", states: ["docs-only", null, null] },
      { endpoint: "mobile/hetek", states: [null, "called", null] },
    ]);
  });

  test("ignores an unknown app, and one that is named twice", () => {
    expect(compare(ds, ["nincs-ilyen", "a", "b"])).toEqual(compare(ds, ["a", "b"]));
    expect(compare(ds, ["a", "b", "a"])).toEqual(compare(ds, ["a", "b"]));
    expect(compare(ds, ["a", "b", "c", "d", "e", "f", "nincs-ilyen", "a"])[0]!.states).toHaveLength(6);
  });

  test("refuses a seventh app", () => {
    expect(compare(ds, ["a", "b", "c", "d", "e", "f"])).toHaveLength(3);
    expect(() => compare(ds, ["a", "b", "c", "d", "e", "f", "g"])).toThrow("Legfeljebb 6 alkalmazás hasonlítható össze");
    expect(TOO_MANY).toBe("Legfeljebb 6 alkalmazás hasonlítható össze");
  });

  test("says the most about an app that uses an endpoint in several ways", () => {
    const twice = (...states: Usage["state"][]) =>
      compare({ ...ds, endpoints: [endpoint("web/x", "/x", [], { usage: states.map((s) => usage("a", s)) })] }, ["a"])[0]!.states;
    expect(twice("unchecked", "called")).toEqual(["called"]);
    expect(twice("docs-only", "defined-only")).toEqual(["defined-only"]);
    expect(twice("defined-only", "unchecked")).toEqual(["unchecked"]);
  });
});

test("rows agree only when every state is the same", () => {
  expect(agree(["called", "called"])).toBe(true);
  expect(agree(["called", "unchecked"])).toBe(false);
  expect(agree(["called", null])).toBe(false);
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
