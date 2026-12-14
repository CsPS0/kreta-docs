import { expect, test } from "bun:test";
import { confidenceOf } from "../src/index.ts";
import { app, dataset, endpoint, source, usage } from "./helpers.ts";

const ds = dataset({
  apps: [
    app("folio", "folio"), app("app-legacy", "folio"), app("tinta", "folio"),
    app("radir", "radir"), app("kreta-api", "nzx"),
    app("szivacs-naplo", "szivacs", "retired"), app("efilc", "efilc", "retired"),
  ],
  sources: [source("nzx", "nzx"), source("old-docs", "old", "v1"), source("other-docs", "other")],
});

const usedBy = (...slugs: string[]) => endpoint({ usage: slugs.map((s) => usage(s)) });
const verified = (e: ReturnType<typeof endpoint>) => ({ ...e, verified: { date: "2026-01-01", accounts: 2 } });

test("forks count as one source", () =>
  expect(confidenceOf(usedBy("app-legacy", "folio", "tinta"), ds)).toBe("single"));
test("nzx.hu and its own library count as one source", () =>
  expect(confidenceOf({ ...usedBy("kreta-api"), sources: ["nzx"] }, ds)).toBe("single"));
test("two families", () => expect(confidenceOf(usedBy("folio", "radir"), ds)).toBe("multiple"));
test("only retired apps", () => expect(confidenceOf(usedBy("szivacs-naplo", "efilc"), ds)).toBe("old"));
test("a real check wins", () => expect(confidenceOf(verified(usedBy("folio")), ds)).toBe("verified"));

test("only v1 sources is old", () =>
  expect(confidenceOf(endpoint({ sources: ["old-docs"] }), ds)).toBe("old"));
test("a retired app plus a current source of another family is multiple", () =>
  expect(confidenceOf({ ...usedBy("szivacs-naplo"), sources: ["other-docs"] }, ds)).toBe("multiple"));
test("every usage counts, whatever its state", () =>
  expect(
    confidenceOf(endpoint({ usage: [usage("folio", { state: "docs-only" }), usage("radir", { state: "defined-only" })] }), ds),
  ).toBe("multiple"));
test("a usage of an app missing from the dataset does not count", () =>
  expect(confidenceOf(usedBy("folio", "nobody"), ds)).toBe("single"));
test("nothing counted is single", () => expect(confidenceOf(endpoint(), ds)).toBe("single"));

test("one app with a usage per method counts once", () => {
  const split = endpoint({ usage: [usage("folio", { method: "GET" }), usage("folio", { method: "POST" }), usage("folio", { method: "DELETE" })] });
  expect(confidenceOf(split, ds)).toBe("single");
  expect(confidenceOf({ ...split, usage: [...split.usage, usage("radir")] }, ds)).toBe("multiple");
});
