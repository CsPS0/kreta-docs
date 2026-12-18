import { expect, test } from "bun:test";
import type { App, Dataset, Endpoint, Group, Source } from "@kreta-docs/schema";
import { completeness, groupCounts, newestUse, siteCounts } from "@/lib/counts";

const endpoint = (group: Group, ...apps: string[]): Endpoint => ({
  id: `${group}/x`, group, host: "school", path: "/x", address: "confirmed", quirks: [], reviewed: false,
  verified: null, operations: [], sources: [],
  usage: apps.map((app) => ({ app, method: "unknown", state: "unchecked", evidence: [] })),
});
const app = (slug: string): App => ({
  slug, repo: `a/${slug}`, url: "", commit: "", name: slug, kind: "app", family: slug, familyReason: "",
  status: "unknown", statusReason: "", license: null, lastActive: "",
});
const source = (slug: string): Source => ({
  slug, name: slug, url: "", license: null, readOn: "", family: slug, covers: "", era: "current",
});
const ds: Dataset = {
  endpoints: [endpoint("web", "a"), endpoint("mobile", "a", "b"), { ...endpoint("web"), sources: ["s"] }, { ...endpoint("web", "a", "a"), sources: ["s"] }],
  apps: [app("a"), app("b"), app("never-used")], sources: [source("s"), source("never-cited")], fields: [], leftOut: [], excluded: [], manualFiles: [],
};

test("every project counts, a description only when an endpoint comes from it", () =>
  expect(siteCounts(ds)).toEqual({ endpoints: 4, projects: 3, sources: 1 }));

test("completeness counts a description, a known response and own errors per group", () => {
  const op = { method: "get", effect: "read", params: [], errors: [] } as unknown as Endpoint["operations"][number];
  const full = { ...endpoint("web"), summary: "x", operations: [{ ...op, response: "R", errors: ["500"] }] };
  expect(completeness({ ...ds, endpoints: [full, endpoint("web"), endpoint("mobile")] })).toEqual([
    { group: "mobile", total: 1, described: 0, sampled: 0, errors: 0 },
    { group: "web", total: 2, described: 1, sampled: 1, errors: 1 },
  ]);
});

test("the newest use is the latest read version among the projects that use it", () => {
  const apps = [{ ...app("a"), lastActive: "2024-01-05" }, { ...app("b"), lastActive: "2026-11-30" }, app("never-used")];
  expect(newestUse(endpoint("mobile", "a", "b"), { ...ds, apps })).toEqual({ date: "2026-11-30", name: "b" });
  expect(newestUse(endpoint("mobile"), { ...ds, apps })).toBeUndefined();
});

test("groups come in the site's order, without the empty ones", () =>
  expect(groupCounts(ds)).toEqual([{ group: "mobile", count: 1 }, { group: "web", count: 3 }]));
