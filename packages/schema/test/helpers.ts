import type { App, Dataset, Endpoint, FieldList, Source, Usage } from "../src/index.ts";

export const app = (slug: string, family: string, status: App["status"] = "working"): App => ({
  slug, repo: `x/${slug}`, url: "https://example.invalid", commit: "0", name: slug, kind: "app",
  family, familyReason: "test", status, statusReason: "test", license: null, lastActive: "2026-01-01",
});

export const source = (slug: string, family: string, era: Source["era"] = "current"): Source => ({
  slug, name: slug, url: "https://example.invalid", license: null, readOn: "2026-01-01",
  family, covers: "test", era,
});

export const endpoint = (over: Partial<Endpoint> = {}): Endpoint => ({
  id: "mobile/a", group: "mobile", host: "example.invalid", path: "/a", address: "confirmed",
  quirks: [], reviewed: false, verified: null, operations: [], usage: [], sources: [], ...over,
});

export const usage = (appSlug: string, over: Partial<Usage> = {}): Usage => ({
  app: appSlug, method: "GET", state: "called", how: "x", evidence: [], ...over,
});

export const dataset = (over: Partial<Dataset> = {}): Dataset => ({
  endpoints: [], apps: [], sources: [], fields: [], leftOut: [], excluded: [], manualFiles: [], ...over,
});

export const fieldList = (name: string, fields: FieldList["fields"], sample: unknown): FieldList => ({
  name, fields, sample,
});
