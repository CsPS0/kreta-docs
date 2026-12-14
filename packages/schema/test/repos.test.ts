import { describe, expect, test } from "bun:test";
import { checkApps, type RepoEntry } from "../src/index.ts";
import { app, dataset } from "./helpers.ts";

describe("checkApps", () => {
  const entry: RepoEntry = { slug: "alpha", repo: "o/alpha", url: "https://github.com/o/alpha", commit: "a".repeat(40) };
  const alpha = { ...app("alpha", "f"), ...entry };
  const run = (...apps: (typeof alpha)[]) => checkApps(dataset({ apps }), [entry]);

  test("an app that matches the repository list is fine", () => expect(run(alpha)).toEqual([]));

  test("a differing repo, url or commit is reported by name", () => {
    expect(run({ ...alpha, repo: "o/other" })).toEqual([{ file: "apps/alpha.yaml", message: 'repo is "o/other", repos.yaml has "o/alpha"' }]);
    expect(run({ ...alpha, url: "https://github.com/o/other" }).map((p) => p.message)).toEqual([expect.stringMatching(/^url is/)]);
    expect(run({ ...alpha, commit: "b".repeat(40) }).map((p) => p.message)).toEqual([expect.stringMatching(/^commit is/)]);
  });

  test("an app that is not in the repository list is reported", () =>
    expect(run({ ...alpha, slug: "ghost" }).map((p) => p.message)).toEqual([expect.stringContaining("ghost")]));

  test("a repository with no app file is fine", () => expect(run()).toEqual([]));
});
