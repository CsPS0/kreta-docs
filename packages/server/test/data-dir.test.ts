import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dataDir } from "../src/data-dir.ts";

const repoData = join(import.meta.dir, "..", "..", "..", "data");

describe("finding the data folder", () => {
  test("in the repository, the data next to the source wins", () => {
    expect(dataDir(repoData, "C:/nowhere/kreta-docs.exe")).toBe(repoData);
  });

  test("in a program, the data next to the program, even in a folder with a space and an accent", () => {
    const dir = mkdtempSync(join(tmpdir(), "kreta docs é "));
    try {
      mkdirSync(join(dir, "data", "endpoints"), { recursive: true });
      expect(dataDir(join(dir, "no-source"), join(dir, "kreta-docs.exe"))).toBe(join(dir, "data"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("in a program, its own data wins over a data folder at the source's place", () => {
    const dir = mkdtempSync(join(tmpdir(), "kreta-docs-"));
    try {
      for (const d of ["source", "program/data"]) mkdirSync(join(dir, d, "endpoints"), { recursive: true });
      expect(dataDir(join(dir, "source"), join(dir, "program", "kreta-docs"))).toBe(join(dir, "program", "data"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("without either, a Hungarian message says where it belongs", () => {
    expect(() => dataDir("Z:/no/source", "Z:/no/kreta-docs.exe")).toThrow("Nem található a data mappa. A programmal egy mappában kell lennie.");
  });
});
