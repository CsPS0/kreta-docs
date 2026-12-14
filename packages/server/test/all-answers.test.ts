import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { checkAnswer, loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { fixedTokens } from "../src/login/tokens.ts";
import { loadPractice } from "../src/practice.ts";

const dataDir = join(import.meta.dir, "..", "..", "..", "data");
const ds = loadDataset(dataDir);
const practice = loadPractice(join(dataDir, "practice"));
const tokens = fixedTokens(practice);

const COVERED_READ_GROUPS = new Set(["mobile", "eadmin", "global", "config"]);
const EXPECTED_501 = new Set([
  "mobile/sajat-ertekelesek-atlagok-osztalycsoportonkent-id",
  "mobile/sajat-hazifeladatok-id-kommentek",
  "mobile/sajat-rendszeruzenetek",
  "mobile/targyieszkoz-isregisztralt",
  "eadmin/kommunikacio-postaladaelemek-olvasatlanokszama",
]);

const MUST_BE_FROM_PEOPLE = new Set([
  "mobile/sajat-ertekelesek",
  "mobile/sajat-ertekelesek-bizonyitvany",
  "mobile/sajat-ertekelesek-nembizonyitvany",
  "mobile/sajat-ertekelesek-atlagok-tantargyiatlagok",
  "mobile/sajat-ertekelesek-atlagok-osztalyatlagok",
  "mobile/sajat-orarendelemek",
  "mobile/sajat-mulasztasok",
  "mobile/sajat-igazolasok",
  "mobile/sajat-hazifeladatok",
  "mobile/sajat-bejelentettszamonkeresek",
  "mobile/sajat-feljegyzesek",
  "mobile/sajat-faliujsagelemek",
  "mobile/sajat-osztalycsoportok",
  "mobile/felhasznalok-alkalmazottak-tanarok-osztalyfonokok",
  "mobile/sajat-fogadoorak",
  "mobile/intezmenyek-tanevrendjeelemek",
  "mobile/sajat-tanevrendjeelemek",
  "mobile/sajat-intezmenyek-tanevrendjeelemek",
  "mobile/sajat-intezmenyek-tanevrendje",
  "mobile/intezmenyek-hetirendek-orarendi",
  "mobile/sajat-intezmenyek-hetirendek-orarendi",
]);

const SINGLE_ITEM_LIST: Record<string, { listPath: string; idField: string }> = {
  "mobile/sajat-ertekelesek-id": { listPath: "/ellenorzo/v3/sajat/Ertekelesek", idField: "Uid" },
  "mobile/sajat-mulasztasok-id": { listPath: "/ellenorzo/v3/sajat/Mulasztasok", idField: "Uid" },
  "mobile/sajat-hazifeladatok-id": { listPath: "/ellenorzo/v3/sajat/HaziFeladatok?datumTol=2026-09-01", idField: "Uid" },
  "mobile/sajat-bejelentettszamonkeresek-id": { listPath: "/ellenorzo/v3/sajat/BejelentettSzamonkeresek", idField: "Uid" },
  "mobile/sajat-feljegyzesek-id": { listPath: "/ellenorzo/v3/sajat/Feljegyzesek", idField: "Uid" },
  "mobile/sajat-fogadoorak-id": { listPath: "/ellenorzo/v3/sajat/Fogadoorak", idField: "Fogadoorak.0.Uid" },
};

function readField(obj: Record<string, unknown>, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split(".")) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

describe("all read answers across accounts and dates", () => {
  test("every read of mobile, eadmin, global, and config answers 200 or expected 501 and passes checkAnswer", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const dates = ["2026-11-09", "2026-10-25", "2027-04-05"];
    const endpoints = ds.endpoints.filter((e) => COVERED_READ_GROUPS.has(e.group));

    for (const acc of practice.accounts) {
      const headers = { Authorization: `Bearer ${tokens[acc.user]}` };
      for (const date of dates) {
        const prefix = `/_ido/${date}`;
        for (const ep of endpoints) {
          for (const op of ep.operations) {
            if (op.effect !== "read" || op.method === "unknown") continue;

            if (ep.id === "mobile/sajat-orarendelem") {
              const ttRes = await server(
                new Request(`http://127.0.0.1:4010${prefix}/ellenorzo/v3/sajat/OrarendElemek`, { headers }),
              );
              const tt = (await ttRes.json()) as Array<Record<string, unknown>>;
              if (tt.length === 0) {
                const nf = await server(
                  new Request(`http://127.0.0.1:4010${prefix}/ellenorzo/v3/sajat/OrarendElem?orarendElemUid=none`, { headers }),
                );
                expect(nf.status).toBe(404);
                continue;
              }
              const uid = String(tt[0]!.Uid);
              const one = await server(
                new Request(`http://127.0.0.1:4010${prefix}/ellenorzo/v3/sajat/OrarendElem?orarendElemUid=${encodeURIComponent(uid)}`, { headers }),
              );
              expect(one.status).toBe(200);
              expect(checkAnswer(await one.json(), op.response!, ds)).toEqual([]);
              continue;
            }

            const singleSpec = SINGLE_ITEM_LIST[ep.id];
            if (singleSpec) {
              const listRes = await server(
                new Request(`http://127.0.0.1:4010${prefix}${singleSpec.listPath}`, { headers }),
              );
              const rows = (await listRes.json()) as Array<Record<string, unknown>>;
              if (rows.length === 0) {
                const path404 = ep.path.replace(/\{[^}]*\}/g, "none");
                const nf = await server(new Request(`http://127.0.0.1:4010${prefix}${path404}`, { headers }));
                expect(nf.status).toBe(404);
                continue;
              }
              const uid = String(readField(rows[0]!, singleSpec.idField));
              const realPath = ep.path.replace(/\{[^}]*\}/g, encodeURIComponent(uid));
              const one = await server(new Request(`http://127.0.0.1:4010${prefix}${realPath}`, { headers }));
              expect(one.status).toBe(200);
              expect(checkAnswer(await one.json(), op.response!, ds)).toEqual([]);
              continue;
            }

            let path = ep.path.replace(/\{[^}]*\}/g, "1");
            if (ep.id === "mobile/sajat-hazifeladatok") path += "?datumTol=2026-09-01";
            else if (ep.id === "mobile/sajat-ertekelesek-atlagok-osztalyatlagok") {
              path += "?oktatasiNevelesiFeladatUid=7,Gimnazium";
            }

            const res = await server(
              new Request(`http://127.0.0.1:4010${prefix}${path}`, {
                method: op.method,
                headers: ep.group === "mobile" || ep.group === "eadmin" ? headers : undefined,
              }),
            );

            if (EXPECTED_501.has(ep.id)) {
              expect(res.status).toBe(501);
              continue;
            }

            if (ep.id === "global/account-redirecttoinstitute") {
              expect(res.status).toBe(302);
              expect(res.headers.get("Location")).toStartWith("http://127.0.0.1:4010");
              continue;
            }

            expect(res.status).toBe(200);

            if (MUST_BE_FROM_PEOPLE.has(ep.id)) {
              expect(res.headers.get("X-Gyakorlo")).not.toContain("forras=minta");
              expect(res.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
            }

            if (op.response) {
              const body = await res.json();
              expect(checkAnswer(body, op.response, ds)).toEqual([]);
            }
          }
        }
      }
    }
  });
});
