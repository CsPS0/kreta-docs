import { describe, expect, test } from "bun:test";
import {
  AppSchema, dayInHungary, EndpointSchema, EvidenceSchema, ExcludedSourceSchema, HistoryEventSchema, RepoEntrySchema, SourceSchema, WhySchema,
} from "../src/index.ts";
import { app, endpoint, source } from "./helpers.ts";

const event = { date: "2022", kind: "api", title: "T", text: "x" };
const repo = { slug: "a", repo: "x/a", commit: "0".repeat(40) };
const errors = (schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string }[] } } }, value: unknown) =>
  schema.safeParse(value).error?.issues.map((i) => i.message) ?? [];

describe("links", () => {
  const places: [string, (url: string) => string[]][] = [
    ["why", (link) => errors(WhySchema, { text: "t", origin: "author", link })],
    ["evidence", (url) => errors(EvidenceSchema, { url, readOn: "2026-01-01" })],
    ["app", (url) => errors(AppSchema, { ...app("a", "f"), url })],
    ["source", (url) => errors(SourceSchema, { ...source("s", "f"), url })],
    ["history", (url) => errors(HistoryEventSchema, { ...event, sources: [{ title: "S", url, readOn: "2026-01-01" }] })],
    ["repository", (url) => errors(RepoEntrySchema, { ...repo, url })],
  ];
  test.each(places)("of %s are https", (_name, errorsOf) => {
    for (const url of ["https://example.invalid", "https://example.invalid/a?b=c#d", "https://example.invalid/%C5%91"]) expect(errorsOf(url)).toEqual([]);
    for (const url of [
      "http://example.invalid/", "javascript:alert(1)", "javascript://github.com/%0Aalert(1)", "data:text/html,x", "example.invalid", "https://",
      "//example.invalid", " https://example.invalid", "https://github.com@example.invalid/", "https://example.invalid/a b", "file:///C:/x", "",
    ]) expect({ url, errors: errorsOf(url) }).toEqual({ url, errors: [expect.stringContaining("https")] });
  });
});

describe("days", () => {
  const places: [string, (day: string) => string[]][] = [
    ["evidence", (readOn) => errors(EvidenceSchema, { url: "https://example.invalid", readOn })],
    ["verified", (date) => errors(EndpointSchema, { ...endpoint(), verified: { date, accounts: 1 } })],
    ["app", (lastActive) => errors(AppSchema, { ...app("a", "f"), lastActive })],
    ["source", (readOn) => errors(SourceSchema, { ...source("s", "f"), readOn })],
    ["history", (readOn) => errors(HistoryEventSchema, { ...event, sources: [{ title: "S", url: "https://example.invalid", readOn }] })],
  ];
  test.each(places)("of %s are whole days that exist", (_name, errorsOf) => {
    for (const day of ["2026-01-01", "2024-02-29"]) expect(errorsOf(day)).toEqual([]);
    for (const day of ["2026-02-29", "2026-13-01", "2026-1-1", "2026-01", "2026", "20260101", "2026-01-01T10:00", "tegnap", ""])
      expect({ day, errors: errorsOf(day) }).toEqual({ day, errors: [expect.stringContaining("YYYY-MM-DD")] });
  });
});

test("today is the day in Hungary, wherever the check runs", () => {
  expect(dayInHungary(new Date("2026-12-13T22:59:59Z"))).toBe("2026-12-13");
  expect(dayInHungary(new Date("2026-12-13T23:00:00Z"))).toBe("2026-12-14");
  expect(dayInHungary(new Date("2026-06-30T22:00:00Z"))).toBe("2026-07-01");
});

test("the name of an app that becomes part of a path is a plain name", () => {
  expect(errors(ExcludedSourceSchema, { app: "kreta-js", file: "a.js", reason: "r" })).toEqual([]);
  for (const name of ["../..", "..", "a/b", "a\\b", "", "A", "a--b"]) expect(errors(ExcludedSourceSchema, { app: name, file: "a.js", reason: "r" })).toHaveLength(1);
});
