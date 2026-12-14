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

function auth(user: string): Record<string, string> {
  return { Authorization: `Bearer ${tokens[user]}` };
}

describe("mobile API — grades and averages", () => {
  test("Bence has percentage and text grades, and subject averages equal weighted average of number grades rounded to 2 decimals", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const gradesRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek", {
        headers: auth("proba.bence"),
      }),
    );
    expect(gradesRes.status).toBe(200);
    expect(gradesRes.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
    const grades = (await gradesRes.json()) as Array<{
      Uid: string;
      ErtekFajta: { Nev: string };
      SzamErtek?: number;
      SulySzazalekErteke?: number;
      Tantargy: { Uid: string; Nev: string };
    }>;
    expect(checkAnswer(grades, "MobilErtekeles[]", ds)).toEqual([]);
    expect(grades.some((g) => g.ErtekFajta.Nev === "Szazalekos" && g.SzamErtek === 84)).toBe(true);
    expect(grades.some((g) => g.ErtekFajta.Nev === "Szoveges")).toBe(true);

    // Single item by Uid
    const singleRes = await server(
      new Request(`http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek/${encodeURIComponent(grades[0]!.Uid)}`, {
        headers: auth("proba.bence"),
      }),
    );
    expect(singleRes.status).toBe(200);
    expect(await singleRes.json()).toEqual(grades[0]);

    // Weighted averages: Matematika has (3*50 + 4*100 + 5*200) / 350 = 1550/350 = 4.43
    // Fizika has (5*100 + 2*50) / 150 = 600/150 = 4
    const avgRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek/Atlagok/TantargyiAtlagok", {
        headers: auth("proba.bence"),
      }),
    );
    expect(avgRes.status).toBe(200);
    const avgs = (await avgRes.json()) as Array<{ Tantargy: { Nev: string }; Atlag?: number }>;
    expect(checkAnswer(avgs, "MobilTantargyiAtlag[]", ds)).toEqual([]);
    const mathAvg = avgs.find((a) => a.Tantargy.Nev === "Matematika");
    const physAvg = avgs.find((a) => a.Tantargy.Nev === "Fizika");
    expect(mathAvg?.Atlag).toBe(4.43);
    expect(physAvg?.Atlag).toBe(4);
  });

  test("class averages accept all three forms of oktatasiNevelesiFeladatUid", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    for (const qs of [
      "oktatasiNevelesiFeladatUid=7,Gimnazium",
      "oktatasiNevelesiFeladatUid=7",
      "oktatasiNevelesiFeladatUid=7&oktatasiNevelesiFeladatUid=7",
    ]) {
      const res = await server(
        new Request(`http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek/Atlagok/OsztalyAtlagok?${qs}`, {
          headers: auth("minta.anna"),
        }),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as Array<{ TanuloAtlag?: number; OsztalyCsoportAtlag?: number }>;
      expect(checkAnswer(body, "MobilOsztalyAtlag[]", ds)).toEqual([]);
      expect(body.length).toBeGreaterThan(0);
    }
  });

  test("Ede gets empty lists for grades and averages", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    for (const path of [
      "/ellenorzo/v3/sajat/Ertekelesek",
      "/ellenorzo/v3/sajat/Ertekelesek/Bizonyitvany",
      "/ellenorzo/v3/sajat/Ertekelesek/NemBizonyitvany",
      "/ellenorzo/v3/sajat/Ertekelesek/Atlagok/TantargyiAtlagok",
      "/ellenorzo/v3/sajat/Ertekelesek/Atlagok/OsztalyAtlagok?oktatasiNevelesiFeladatUid=7,Gimnazium",
    ]) {
      const res = await server(new Request(`http://127.0.0.1:4010${path}`, { headers: auth("ures.ede") }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([]);
      expect(res.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
    }
  });
});
