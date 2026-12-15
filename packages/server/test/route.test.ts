import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { findOperation } from "../src/route.ts";

const ds = loadDataset(join(import.meta.dir, "..", "..", "..", "data"));

describe("findOperation", () => {
  test("no path of the dataset starts with /_", () => {
    const bad = ds.endpoints.filter((e) => e.path.startsWith("/_")).map((e) => e.id);
    expect(bad).toEqual([]);
  });

  test("every path of the dataset finds its own endpoint with {...} replaced by 1", () => {
    for (const ep of ds.endpoints) {
      const concrete = ep.path.replace(/\{[^}]*\}/g, "1");
      for (const op of ep.operations) {
        if (op.method === "unknown") continue;
        const found = findOperation(ds, op.method, concrete);
        expect(found).toMatchObject({ endpoint: { id: ep.id }, operation: { method: op.method } });
      }
    }
  });

  test("fixed segments win over parameter segments left to right", () => {
    const fixed = findOperation(ds, "GET", "/ellenorzo/v3/sajat/Ertekelesek/Bizonyitvany");
    expect(fixed).toMatchObject({
      endpoint: { id: "mobile/sajat-ertekelesek-bizonyitvany" },
      operation: { method: "GET" },
      params: {},
    });

    const param = findOperation(ds, "GET", "/ellenorzo/v3/sajat/Ertekelesek/123");
    expect(param).toMatchObject({
      endpoint: { id: "mobile/sajat-ertekelesek-id" },
      operation: { method: "GET" },
      params: { id: "123" },
    });
  });

  test("ignores case, trailing slash, double slash, and decodes %2C in variable parts", () => {
    const res = findOperation(ds, "get", "//ELLENORZO/V3//sajat/Ertekelesek/9001%2CErtekeles/");
    expect(res).toMatchObject({
      endpoint: { id: "mobile/sajat-ertekelesek-id" },
      operation: { method: "GET" },
      params: { id: "9001,Ertekeles" },
    });
  });

  test("unknown path returns 404 and known path with wrong method returns 405 with Allow", () => {
    expect(findOperation(ds, "GET", "/nincs/ilyen/vegpoint")).toEqual({ status: 404 });

    const wrongMethod = findOperation(ds, "DELETE", "/ellenorzo/v3/sajat/Ertekelesek/Bizonyitvany");
    expect(wrongMethod).toEqual({ status: 405, allow: ["GET"] });
  });
});
