import { expect, test } from "bun:test";
import { canonical, type Candidate } from "../src/canonical.ts";
import fixture from "./fixtures/raw.json";

const { raw, dropped, nzx, expected } = fixture as {
  raw: Record<string, string[]>;
  dropped: string[];
  nzx: string[];
  expected: string[][];
};

const prefix = (host: string) => (host === "school" ? "{school}" : host);
const pair = (c: Candidate): [string, string] => [c.group, `${prefix(c.host)}${c.path}`.toLowerCase()];

const found = new Map<string, [string, string]>();
const add = (c: Candidate | null) => {
  if (c) found.set(pair(c).join(" "), pair(c));
};
for (const [repo, addresses] of Object.entries(raw)) for (const a of addresses) add(canonical(a, repo));
for (const a of nzx) add(canonical(a, "nzx/none"));

const sizes = (pairs: Iterable<[string, string]>) => {
  const n: Record<string, number> = {};
  for (const [g] of pairs) n[g] = (n[g] ?? 0) + 1;
  return n;
};

test("the group sizes of the research", () =>
  expect(sizes(found.values())).toEqual({
    idp: 10, mobile: 58, eadmin: 43, "eadmin-web": 7, files: 1, dkt: 2, "dkt-mobil": 26,
    "dkt-web": 21, teacher: 21, web: 87, global: 9, config: 3, legacy: 24,
  }));

test("the same 312 group and path pairs as the research", () => {
  const want = expected.map((p) => p.join(" ")).sort();
  expect(want.length).toBe(312);
  expect([...found.keys()].sort()).toEqual(want);
});

test("addresses the research left out stay out", () => {
  for (const a of dropped) expect(canonical(a, "x/y")).toBeNull();
});
