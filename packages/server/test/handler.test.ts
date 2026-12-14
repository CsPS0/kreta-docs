import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { checkAnswer, loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { readPrefixes, PrefixError } from "../src/prefix.ts";

const ds = loadDataset(join(import.meta.dir, "..", "..", "..", "data"));
const COVERED = new Set(["idp", "mobile", "eadmin", "global", "config"]);

describe("readPrefixes", () => {
  test("parses prefixes in any order and preserves base", () => {
    expect(readPrefixes("/_terem/szoba-1/_ido/most/_helyzet/lassu/ellenorzo/v3/sajat/Ertekelesek")).toEqual({
      path: "/ellenorzo/v3/sajat/Ertekelesek",
      base: "/_terem/szoba-1/_ido/most/_helyzet/lassu",
      room: "szoba-1",
      time: "most",
      situation: "lassu",
    });
  });

  test("leaves /_gyakorlo/reset in path", () => {
    expect(readPrefixes("/_terem/r1/_gyakorlo/reset")).toEqual({
      path: "/_gyakorlo/reset",
      base: "/_terem/r1",
      room: "r1",
    });
  });

  test("rejects duplicate prefixes, missing values, and invalid room names", () => {
    expect(() => readPrefixes("/_ido/most/_ido/2027-01-01/a")).toThrow(PrefixError);
    expect(() => readPrefixes("/_helyzet")).toThrow(PrefixError);
    expect(() => readPrefixes("/_terem/rossz_nev/a")).toThrow(PrefixError);
    expect(() => readPrefixes(`/_terem/${"a".repeat(41)}/a`)).toThrow(PrefixError);
  });
});

describe("createPracticeServer", () => {
  test("returns valid documented sample for every covered endpoint with a field list", async () => {
    const server = createPracticeServer({ dataset: ds, mode: "local" });
    for (const ep of ds.endpoints) {
      if (!COVERED.has(ep.group)) continue;
      const concrete = ep.path.replace(/\{[^}]*\}/g, "1");
      for (const op of ep.operations) {
        if (op.method === "unknown" || !op.response) continue;
        const res = await server(new Request(`http://127.0.0.1:4010${concrete}`, { method: op.method }));
        expect(res.status).toBe(200);
        const body = await res.json();
        if (op.response.endsWith("[]")) {
          expect(Array.isArray(body)).toBe(true);
        }
        expect(checkAnswer(body, op.response, ds)).toEqual([]);
        expect(res.headers.get("X-Gyakorlo")).toContain("forras=minta");
      }
    }
  });

  test("read without field list returns 501 with gyakorlo error body", async () => {
    const server = createPracticeServer({ dataset: ds, mode: "local" });
    const res = await server(new Request("http://127.0.0.1:4010/nonce"));
    expect(res.status).toBe(501);
    const body = (await res.json()) as { gyakorlo: { kod: string; uzenet: string } };
    expect(body.gyakorlo.kod).toBe("nem-ismert");
    expect(typeof body.gyakorlo.uzenet).toBe("string");
  });

  test("uncovered groups return 501 mentioning the group is not covered yet", async () => {
    const server = createPracticeServer({ dataset: ds, mode: "local" });
    for (const group of ["dkt", "dkt-mobil", "dkt-web", "web", "teacher", "legacy", "eadmin-web"]) {
      const ep = ds.endpoints.find((e) => e.group === group)!;
      const op = ep.operations.find((o) => o.method !== "unknown")!;
      const concrete = ep.path.replace(/\{[^}]*\}/g, "1");
      const res = await server(new Request(`http://127.0.0.1:4010${concrete}`, { method: op.method }));
      expect(res.status).toBe(501);
      const body = (await res.json()) as { gyakorlo: { kod: string; uzenet: string } };
      expect(body.gyakorlo.kod).toBe("nem-lefedett-csoport");
      expect(body.gyakorlo.uzenet).toContain(group);
    }
  });

  test("write without field list returns 200 empty body when called, 501 when not called", async () => {
    const server = createPracticeServer({ dataset: ds, mode: "local" });

    // Called write without response: mobile/profil-aktiv (POST)
    const calledRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/profil/aktiv", { method: "POST" }),
    );
    expect(calledRes.status).toBe(200);
    expect(await calledRes.text()).toBe("");
    expect(calledRes.headers.get("X-Gyakorlo")).toContain("torzs=ismeretlen; hatas=nincs");

    // Uncalled write without response: mobile/sajat-hazifeladatok-megoldva (POST)
    const uncalledRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/HaziFeladatok/Megoldva", { method: "POST" }),
    );
    expect(uncalledRes.status).toBe(501);
  });

  test("X-Gyakorlo header orders flags properly including assumed address and old confidence", async () => {
    const server = createPracticeServer({ dataset: ds, mode: "local" });

    // global/api-v1-institute-id has address: assumed, response: global.Intezmeny, single/old confidence
    const assumedRes = await server(new Request("http://127.0.0.1:4010/api/v1/institute/1"));
    expect(assumedRes.status).toBe(200);
    expect(assumedRes.headers.get("X-Gyakorlo")).toMatch(
      /^forras=minta; bizonyossag=(tobb-forras|egy-forras|regi); cim=feltetelezett$/,
    );

    // mobile/sajat-ertekelesek has multiple sources and confirmed address
    const multiRes = await server(new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek"));
    expect(multiRes.headers.get("X-Gyakorlo")).toBe("forras=minta; bizonyossag=tobb-forras");

    // Write with field list: eadmin/ideiglenesfajlok POST -> hatas=nincs
    const writeRes = await server(new Request("http://127.0.0.1:4010/api/v1/ideiglenesfajlok", { method: "POST" }));
    expect(writeRes.headers.get("X-Gyakorlo")).toMatch(/^forras=minta; bizonyossag=[^;]+; hatas=nincs$/);
  });

  test("CORS reflects Origin, allows credentials, exposes X-Gyakorlo, and handles preflight 204", async () => {
    const server = createPracticeServer({ dataset: ds, mode: "local" });

    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
      const preflight = await server(
        new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek", {
          method: "OPTIONS",
          headers: {
            Origin: "https://a.example",
            "Access-Control-Request-Method": method,
          },
        }),
      );
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("https://a.example");
      expect(preflight.headers.get("Access-Control-Allow-Credentials")).toBe("true");
      expect(preflight.headers.get("Access-Control-Expose-Headers")).toBe("X-Gyakorlo");
    }

    const getRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek", {
        headers: { Origin: "https://a.example" },
      }),
    );
    expect(getRes.headers.get("Access-Control-Allow-Origin")).toBe("https://a.example");
    expect(getRes.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(getRes.headers.get("Access-Control-Expose-Headers")).toBe("X-Gyakorlo");
  });

  test("logs only method, path without query, and status (never token or query)", async () => {
    const logs: string[] = [];
    const server = createPracticeServer({
      dataset: ds,
      mode: "local",
      log: (line) => logs.push(line),
    });
    const res = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek?datumTol=x", {
        headers: { Authorization: "Bearer titok-ertek" },
      }),
    );
    expect(res.status).toBe(200);
    expect(logs).toEqual(["GET /ellenorzo/v3/sajat/Ertekelesek 200"]);
    expect(logs[0]).not.toContain("x");
    expect(logs[0]).not.toContain("titok");
  });
});
