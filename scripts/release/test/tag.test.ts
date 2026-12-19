import { expect, test } from "bun:test";
import { tagProblems } from "../src/tag.ts";

const ok = { version: "0.2.0", branch: "main", dirty: false, tags: ["v0.1.0", "v0.1.1"] };

test("a clean main with a new, higher version can be tagged", () => {
  expect(tagProblems(ok)).toEqual([]);
  expect(tagProblems({ ...ok, tags: [] })).toEqual([]);
  expect(tagProblems({ ...ok, version: "0.10.0", tags: ["v0.9.0"] })).toEqual([]);
});

test("a wrong version, another branch, uncommitted work, an existing or lower version are refused", () => {
  expect(tagProblems({ ...ok, version: "v0.2.0" })[0]).toContain("Érvénytelen verzió");
  expect(tagProblems({ ...ok, branch: "publish-prep" })[0]).toContain("main ágról");
  expect(tagProblems({ ...ok, dirty: true })[0]).toContain("nem commitolt");
  expect(tagProblems({ ...ok, version: "0.1.1" })).toEqual(["A v0.1.1 címke már létezik."]);
  expect(tagProblems({ ...ok, version: "0.1.0", tags: ["v0.1.1"] })[0]).toContain("nagyobbnak");
  expect(tagProblems({ ...ok, version: "0.9.0", tags: ["v0.10.0"] })[0]).toContain("(0.10.0)");
});
