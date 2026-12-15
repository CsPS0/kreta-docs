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

describe("mobile API — timetable and absences", () => {
  test("Anna's timetable has 5 days, starts at 2026-11-09T07:00:00Z, has cancelled and substituted lessons, and is deterministic", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const url = "http://127.0.0.1:4010/ellenorzo/v3/sajat/OrarendElemek?datumTol=2026-11-09&datumIg=2026-11-16";

    const res1 = await server(new Request(url, { headers: auth("minta.anna") }));
    const res2 = await server(new Request(url, { headers: auth("minta.anna") }));
    expect(res1.status).toBe(200);
    expect(res1.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");

    const bytes1 = await res1.text();
    const bytes2 = await res2.text();
    expect(bytes1).toBe(bytes2);

    const lessons = JSON.parse(bytes1) as Array<{
      Uid: string;
      Datum: string;
      KezdetIdopont: string;
      Tipus: { Nev: string };
      Allapot?: { Nev: string };
      HelyettesTanarNeve?: string;
    }>;
    expect(checkAnswer(lessons, "MobilOra[]", ds)).toEqual([]);

    const days = new Set(lessons.map((l) => l.Datum));
    expect(days.size).toBe(5);
    expect(lessons[0]!.KezdetIdopont).toBe("2026-11-09T07:00:00Z");
    expect(lessons.some((l) => l.Allapot?.Nev === "Elmaradt")).toBe(true);
    expect(lessons.some((l) => typeof l.HelyettesTanarNeve === "string" && l.HelyettesTanarNeve.length > 0)).toBe(true);

    // Single lesson lookup
    const oneRes = await server(
      new Request(
        `http://127.0.0.1:4010/ellenorzo/v3/sajat/OrarendElem?orarendElemUid=${encodeURIComponent(lessons[0]!.Uid)}`,
        { headers: auth("minta.anna") },
      ),
    );
    expect(oneRes.status).toBe(200);
    expect(await oneRes.json()).toEqual(lessons[0]);
  });

  test("2027-11-08 week shifts the same timetable into that week", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const res = await server(
      new Request(
        "http://127.0.0.1:4010/ellenorzo/v3/sajat/OrarendElemek?datumTol=2027-11-08&datumIg=2027-11-15",
        { headers: auth("minta.anna") },
      ),
    );
    expect(res.status).toBe(200);
    const lessons = (await res.json()) as Array<{ KezdetIdopont: string }>;
    expect(checkAnswer(lessons, "MobilOra[]", ds)).toEqual([]);
    expect(lessons.length).toBe(20);
    expect(lessons[0]!.KezdetIdopont).toBe("2027-11-08T07:00:00Z");
  });

  test("autumn break returns only TanevRendjeEsemeny and no lessons, and range over 42 days returns 400", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const breakRes = await server(
      new Request(
        "http://127.0.0.1:4010/ellenorzo/v3/sajat/OrarendElemek?datumTol=2026-10-26&datumIg=2026-10-31",
        { headers: auth("minta.anna") },
      ),
    );
    expect(breakRes.status).toBe(200);
    const events = (await breakRes.json()) as Array<{ Tipus: { Nev: string } }>;
    expect(checkAnswer(events, "MobilOra[]", ds)).toEqual([]);
    expect(events.length).toBe(5);
    expect(events.every((e) => e.Tipus.Nev === "TanevRendjeEsemeny")).toBe(true);

    const tooLong = await server(
      new Request(
        "http://127.0.0.1:4010/ellenorzo/v3/sajat/OrarendElemek?datumTol=2026-09-01&datumIg=2026-11-01",
        { headers: auth("minta.anna") },
      ),
    );
    expect(tooLong.status).toBe(400);
  });

  test("Lili has 60 absences and each points to a matching lesson in her timetable", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const absRes = await server(
      new Request("http://127.0.0.1:4010/_ido/2027-06-15/ellenorzo/v3/sajat/Mulasztasok", {
        headers: auth("pelda.lili"),
      }),
    );
    expect(absRes.status).toBe(200);
    expect(absRes.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
    const absences = (await absRes.json()) as Array<{
      Uid: string;
      Datum: string;
      RogzitoTanarNeve: string;
      Tantargy: { Nev: string };
      Ora: { KezdoDatum: string; VegDatum: string; Oraszam?: number };
    }>;
    expect(checkAnswer(absences, "MobilMulasztas[]", ds)).toEqual([]);
    expect(absences).toHaveLength(60);

    // Check against timetable for each absence's day
    const checkedDays = new Set<string>();
    const lessonsBySlot = new Map<string, { TanarNeve?: string; Tantargy?: { Nev: string } }>();
    for (const ab of absences) {
      const dayIso = ab.Ora.KezdoDatum.slice(0, 10);
      if (!checkedDays.has(dayIso)) {
        checkedDays.add(dayIso);
        const ttRes = await server(
          new Request(
            `http://127.0.0.1:4010/ellenorzo/v3/sajat/OrarendElemek?datumTol=${dayIso}&datumIg=${dayIso}T23:59:59Z`,
            { headers: auth("pelda.lili") },
          ),
        );
        expect(ttRes.status).toBe(200);
        const tt = (await ttRes.json()) as Array<{
          KezdetIdopont: string;
          TanarNeve?: string;
          Tantargy?: { Nev: string };
        }>;
        for (const l of tt) lessonsBySlot.set(l.KezdetIdopont, l);
      }
      const match = lessonsBySlot.get(ab.Ora.KezdoDatum);
      expect(match).toBeDefined();
      expect(match!.TanarNeve).toBe(ab.RogzitoTanarNeve);
      expect(match!.Tantargy?.Nev).toBe(ab.Tantargy.Nev);
    }

    const singleAbs = await server(
      new Request(
        `http://127.0.0.1:4010/ellenorzo/v3/sajat/Mulasztasok/${encodeURIComponent(absences[0]!.Uid)}`,
        { headers: auth("pelda.lili") },
      ),
    );
    expect(singleAbs.status).toBe(200);
    expect(await singleAbs.json()).toEqual(absences[0]);
  });

  test("Ede gets empty lists for timetable, absences, and justifications", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    for (const path of [
      "/ellenorzo/v3/sajat/OrarendElemek?datumTol=2026-11-09&datumIg=2026-11-16",
      "/ellenorzo/v3/sajat/Mulasztasok",
      "/ellenorzo/v3/sajat/Igazolasok",
    ]) {
      const res = await server(new Request(`http://127.0.0.1:4010${path}`, { headers: auth("ures.ede") }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([]);
      expect(res.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
    }
  });
});

describe("mobile API — homework, notes, student, receptions, school-year, and files", () => {
  test("homework without datumTol gives 500, and with datumTol answers from people", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const missingFrom = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/HaziFeladatok", {
        headers: auth("minta.anna"),
      }),
    );
    expect(missingFrom.status).toBe(500);

    const okRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/HaziFeladatok?datumTol=2026-11-01", {
        headers: auth("minta.anna"),
      }),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
    const hws = (await okRes.json()) as Array<{ Uid: string }>;
    expect(checkAnswer(hws, "MobilHaziFeladat[]", ds)).toEqual([]);
    expect(hws).toHaveLength(2);

    const single = await server(
      new Request(`http://127.0.0.1:4010/ellenorzo/v3/sajat/HaziFeladatok/${hws[0]!.Uid}`, {
        headers: auth("minta.anna"),
      }),
    );
    expect(single.status).toBe(200);
    expect(await single.json()).toEqual(hws[0]);
  });

  test("Ede gets empty lists for all remaining lists and no optional fields on student page", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    for (const path of [
      "/ellenorzo/v3/sajat/HaziFeladatok?datumTol=2026-09-01",
      "/ellenorzo/v3/sajat/BejelentettSzamonkeresek",
      "/ellenorzo/v3/sajat/Feljegyzesek",
      "/ellenorzo/v3/sajat/FaliujsagElemek",
      "/ellenorzo/v3/sajat/Fogadoorak",
    ]) {
      const res = await server(new Request(`http://127.0.0.1:4010${path}`, { headers: auth("ures.ede") }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([]);
      expect(res.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
    }

    const studentRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/TanuloAdatlap", {
        headers: auth("ures.ede"),
      }),
    );
    expect(studentRes.status).toBe(200);
    expect(studentRes.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
    const student = (await studentRes.json()) as Record<string, unknown>;
    expect(checkAnswer(student, "MobilTanuloAdatlap", ds)).toEqual([]);
    expect(student.Nev).toBe("Üres Ede");
    expect(student.Telefonszam).toBeUndefined();
    expect(student.EmailCim).toBeUndefined();
    expect(student.Gondviselok).toEqual([]);
    const bank = student.Bankszamla as Record<string, unknown>;
    expect(bank.BankszamlaTulajdonosNeve).toBeUndefined();
    expect(bank.BankszamlaTulajdonosTipusId).toBeUndefined();
  });

  test("attachments and certificates return a small PDF with application/pdf", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    for (const path of [
      "/ellenorzo/v3/sajat/Csatolmany/1",
      "/ellenorzo/V3/Sajat/HaziFeladatok/Csatolmanyok/1",
      "/ellenorzo/V3/documents/digitalisbizonyitvanyok/1/file",
      "/api/v1/dokumentumok/hatarozatok/1",
      "/api/v1/dokumentumok/kerelmek/1",
      "/api/v1/dokumentumok/uzenetek/1",
    ]) {
      const res = await server(new Request(`http://127.0.0.1:4010${path}`, { headers: auth("minta.anna") }));
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/pdf");
      const bytes = await res.arrayBuffer();
      const head = new TextDecoder().decode(bytes.slice(0, 5));
      expect(head).toBe("%PDF-");
    }
  });

  test("hand-coded non-field-list reads return expected values", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    const studentLegal = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/Gondviselo/IsTorvenyesKepviselo", {
        headers: auth("minta.anna"),
      }),
    );
    expect(studentLegal.status).toBe(200);
    expect(await studentLegal.json()).toBe(false);

    const guardianLegal = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/Gondviselo/IsTorvenyesKepviselo", {
        headers: auth("szulo.minta.anna"),
      }),
    );
    expect(guardianLegal.status).toBe(200);
    expect(await guardianLegal.json()).toBe(true);

    for (const path of [
      "/ellenorzo/v3/TargyiEszkoz/IsEszkozKiosztva",
      "/ellenorzo/v3/TargyiEszkoz/IsRegisztracioEngedelyezett",
    ]) {
      const res = await server(new Request(`http://127.0.0.1:4010${path}`, { headers: auth("minta.anna") }));
      expect(res.status).toBe(200);
      expect(await res.json()).toBe(false);
    }

    const enabledRes = await server(
      new Request("http://127.0.0.1:4010/FelhasznaloStatusz/IsEnabledInKretaSzuloiMobilApp"),
    );
    expect(enabledRes.status).toBe(200);
    expect(await enabledRes.text()).toBe("true");

    const modRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/intezmenyek/sajat/modulok", { headers: auth("minta.anna") }),
    );
    expect(modRes.status).toBe(200);
    const modules = (await modRes.json()) as unknown[];
    expect(Array.isArray(modules)).toBe(true);
    expect(modules.every((m) => typeof m === "string")).toBe(true);

    const redirectRes = await server(
      new Request("http://127.0.0.1:4010/account/redirecttoinstitute", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "InstituteCode=gyakorloiskola",
      }),
    );
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get("Location")).toStartWith("http://127.0.0.1:4010");
  });
});
