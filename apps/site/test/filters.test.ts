import { describe, expect, test } from "bun:test";
import { applyFilters, choicesOf, keepFilters, NO_FILTERS, readFilters, writeFilters, type Filters } from "@/lib/filters";
import { buildIndex } from "@/lib/search";
import { fixture } from "./fixture";

const ix = buildIndex(fixture);
const choices = choicesOf(ix);
const ids = (filters: Partial<Filters>) => applyFilters(ix, { ...NO_FILTERS, ...filters }).endpoints.map((e) => e.id);

describe("the address", () => {
  const all: Filters = { q: "Őszi lista", app: "ora", confidence: "multiple", effect: "write", groups: ["mobile", "idp"] };

  test("keeps every filter", () => expect(readFilters(writeFilters(ix, all), choices)).toEqual(all));
  test("uses the agreed names", () =>
    expect(writeFilters(ix, { ...all, q: "ora" })).toBe("?q=ora&app=ora&forras=multiple&hatas=write&csoport=mobile,idp"));
  test("is bare without filters", () => {
    expect(writeFilters(ix, NO_FILTERS)).toBe("");
    expect(readFilters("", choices)).toEqual(NO_FILTERS);
  });
  test("ignores what it does not know", () => {
    expect(readFilters("?app=nope&forras=__proto__&hatas=WRITE&csoport=nope,,legacy&x=1", choices)).toEqual(NO_FILTERS);
    expect(readFilters("?csoport=nope,idp,idp,mobile&app=never-used", choices)).toEqual({ ...NO_FILTERS, groups: ["mobile", "idp"] });
  });
  test("gets only the clean part of a pasted address, while the list keeps it whole", () => {
    const q = "https://anna:titok@klik123.e-kreta.hu/ellenorzo/77?b=1&c=2#d, 100%";
    expect(writeFilters(ix, { ...all, q })).toBe("?q=%2Fellenorzo%2F%7B%7D&app=ora&forras=multiple&hatas=write&csoport=mobile,idp");
    expect(readFilters(keepFilters({ ...all, q }), choices)).toEqual({ ...all, q });
  });
  test("does not break on half a character or a bad escape", () => {
    expect(() => writeFilters(ix, { ...NO_FILTERS, q: "\ud83d" })).not.toThrow();
    expect(() => readFilters("?q=%E0%A4%A&csoport=%", choices)).not.toThrow();
  });
});

test("only what the data has can be chosen", () => {
  expect(choices.groups).toEqual(["mobile", "idp", "teacher"]);
  expect(choices.confidences).toEqual(["multiple", "single"]);
  expect(choices.effects).toEqual(["read", "write", "unknown"]);
  expect(choices.apps.map((a) => a.slug)).toEqual(["kek", "ora", "szurke-ora"]);
});

describe("applyFilters", () => {
  test("without filters gives everything, in the list's order", () =>
    expect(ids({})).toEqual(ix.endpoints.map((e) => e.id)));
  test("by app", () => expect(ids({ app: "szurke-ora" })).toEqual(["mobile/lista-id"]));
  test("by confidence", () => expect(ids({ confidence: "multiple" })).toEqual(["mobile/lista-id", "idp/connect-token"]));
  test("by effect: one operation that has it is enough", () => {
    expect(ids({ effect: "write" })).toEqual(["mobile/lista-id"]);
    expect(ids({ effect: "read" })).toContain("mobile/lista-id");
    expect(ids({ effect: "unknown" })).toEqual(["mobile/lista-osszes"]);
  });
  test("by more groups", () => expect(ids({ groups: ["idp", "teacher"] })).toHaveLength(3));
  test("by text, best first", () => expect(ids({ q: "osszes lista" })).toEqual(["mobile/lista-osszes"]));
  test("a query with nothing to search for does not hide anything", () => {
    for (const q of [" ", "/", "https://"]) expect(ids({ q })).toHaveLength(ix.endpoints.length);
  });
  test("all together", () => {
    expect(ids({ q: "lista", app: "kek", effect: "write", confidence: "multiple", groups: ["mobile"] })).toEqual(["mobile/lista-id"]);
    expect(ids({ q: "lista", app: "kek", effect: "write", confidence: "multiple", groups: ["idp"] })).toEqual([]);
  });
  test("counts every group as if no group were chosen", () => {
    const { counts } = applyFilters(ix, { ...NO_FILTERS, app: "kek", groups: ["idp"] });
    expect(Object.fromEntries(counts)).toEqual({ mobile: 1, idp: 1, teacher: 1 });
  });
});
