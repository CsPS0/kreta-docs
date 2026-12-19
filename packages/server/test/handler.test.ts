import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { checkAnswer, loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { fixedTokens } from "../src/login/tokens.ts";
import { loadPractice } from "../src/practice.ts";
import { readPrefixes, PrefixError } from "../src/prefix.ts";

const dataDir = join(import.meta.dir, "..", "..", "..", "data");
const ds = loadDataset(dataDir);
const practice = loadPractice(join(dataDir, "practice"));
const annaToken = fixedTokens(practice)["minta.anna"]!;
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
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    for (const ep of ds.endpoints) {
      if (!COVERED.has(ep.group)) continue;
      const concretePath = ep.path.replace(/\{[^}]*\}/g, () => {
        if (ep.id === "mobile/sajat-ertekelesek-id") return "9001001,Ertekeles";
        if (ep.id === "mobile/sajat-mulasztasok-id") return "8501001";
        if (ep.id === "mobile/sajat-hazifeladatok-id") return "600101";
        if (ep.id === "mobile/sajat-bejelentettszamonkeresek-id") return "700101";
        if (ep.id === "mobile/sajat-feljegyzesek-id") return "800101";
        if (ep.id === "mobile/sajat-fogadoorak-id") return "950101";
        if (ep.id === "eadmin/kommunikacio-postaladaelemek-id") return "8012";
        return "1";
      });
      let concrete = concretePath;
      if (ep.id === "mobile/sajat-orarendelem") concrete = `${concretePath}?orarendElemUid=12026110901,TanitasiOra`;
      else if (ep.id === "mobile/sajat-hazifeladatok") concrete = `${concretePath}?datumTol=2026-09-01`;
      for (const op of ep.operations) {
        if (op.method === "unknown" || !op.response) continue;
        if (ep.id === "idp/connect-token") continue;
        const headers =
          ep.group === "mobile" || ep.group === "eadmin" ? { Authorization: `Bearer ${annaToken}` } : undefined;
        let reqBody: FormData | undefined;
        if (ep.id === "eadmin/ideiglenesfajlok" && op.method === "POST") {
          const fd = new FormData();
          fd.append("fajl", new File(["teszt"], "teszt.txt"));
          reqBody = fd;
        }
        const res = await server(
          new Request(`http://127.0.0.1:4010${concrete}`, { method: op.method, headers, body: reqBody }),
        );
        expect(res.status).toBe(200);
        const body = await res.json();
        if (op.response.endsWith("[]")) {
          expect(Array.isArray(body)).toBe(true);
        }
        expect(checkAnswer(body, op.response, ds)).toEqual([]);
        expect(res.headers.get("X-Gyakorlo")).toMatch(/^forras=(minta|szemelyek)/);
      }
    }
  });

  test("read without field list returns 501 with gyakorlo error body", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const res = await server(new Request("http://127.0.0.1:4010/security"));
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
      const concretePath = ep.path.replace(/\{[^}]*\}/g, () => {
        if (ep.id === "mobile/sajat-ertekelesek-id") return "9001001,Ertekeles";
        if (ep.id === "mobile/sajat-mulasztasok-id") return "8501001";
        if (ep.id === "mobile/sajat-hazifeladatok-id") return "600101";
        if (ep.id === "mobile/sajat-bejelentettszamonkeresek-id") return "700101";
        if (ep.id === "mobile/sajat-feljegyzesek-id") return "800101";
        if (ep.id === "mobile/sajat-fogadoorak-id") return "950101";
        return "1";
      });
      let concrete = concretePath;
      if (ep.id === "mobile/sajat-orarendelem") concrete = `${concretePath}?orarendElemUid=12026110901,TanitasiOra`;
      else if (ep.id === "mobile/sajat-hazifeladatok") concrete = `${concretePath}?datumTol=2026-09-01`;
      const res = await server(new Request(`http://127.0.0.1:4010${concrete}`, { method: op.method }));
      expect(res.status).toBe(501);
      const body = (await res.json()) as { gyakorlo: { kod: string; uzenet: string } };
      expect(body.gyakorlo.kod).toBe("nem-lefedett-csoport");
      expect(body.gyakorlo.uzenet).toContain(group);
    }
  });

  test("write without field list returns 200 empty body when called, 501 when not called", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    // Called write without response: mobile/profil-aktiv (POST)
    const calledRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/profil/aktiv", {
        method: "POST",
        headers: { Authorization: `Bearer ${annaToken}` },
      }),
    );
    expect(calledRes.status).toBe(200);
    expect(await calledRes.text()).toBe("");
    expect(calledRes.headers.get("X-Gyakorlo")).toContain("torzs=ismeretlen; hatas=nincs");

    // Uncalled write without response: eadmin/root-ideiglenesfajlok (POST /ideiglenesfajlok)
    const uncalledRes = await server(
      new Request("http://127.0.0.1:4010/ideiglenesfajlok", {
        method: "POST",
        headers: { Authorization: `Bearer ${annaToken}` },
      }),
    );
    expect(uncalledRes.status).toBe(501);
  });

  test("X-Gyakorlo header orders flags properly including assumed address and old confidence", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    // global/api-v1-institute-id has address: assumed, response: global.Intezmeny, single/old confidence
    const assumedRes = await server(new Request("http://127.0.0.1:4010/api/v1/institute/1"));
    expect(assumedRes.status).toBe(200);
    expect(assumedRes.headers.get("X-Gyakorlo")).toMatch(
      /^forras=minta; bizonyossag=(tobb-forras|egy-forras|regi); cim=feltetelezett$/,
    );

    // mobile/sajat-ertekelesek has multiple sources (and a check with a real account), a confirmed address, and answers from people
    const multiRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek", {
        headers: { Authorization: `Bearer ${annaToken}` },
      }),
    );
    expect(multiRes.headers.get("X-Gyakorlo")).toMatch(/^forras=szemelyek; bizonyossag=(ellenorzott|tobb-forras)$/);

    // global/api-v2-institute uses documented sample
    const sampleRes = await server(new Request("http://127.0.0.1:4010/api/v2/Institute"));
    expect(sampleRes.headers.get("X-Gyakorlo")).toMatch(/^forras=minta; bizonyossag=/);

    // Write with field list that has no side effect: global/api-v2-registration POST -> hatas=nincs
    const writeRes = await server(
      new Request("http://127.0.0.1:4010/api/v2/Registration", {
        method: "POST",
      }),
    );
    expect(writeRes.headers.get("X-Gyakorlo")).toMatch(/^forras=minta; bizonyossag=[^;]+; hatas=nincs$/);
  });

  test("CORS reflects Origin, allows credentials, exposes X-Gyakorlo, and handles preflight 204", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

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
        headers: { Origin: "https://a.example", Authorization: `Bearer ${annaToken}` },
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
      practice,
      mode: "local",
      log: (line) => logs.push(line),
    });
    const res = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek?szuro=x", {
        headers: { Authorization: `Bearer ${annaToken}` },
      }),
    );
    expect(res.status).toBe(200);
    expect(logs).toEqual(["GET /ellenorzo/v3/sajat/Ertekelesek 200"]);
    expect(logs[0]).not.toContain("x");
    expect(logs[0]).not.toContain(annaToken.slice(0, 12));
  });
});
