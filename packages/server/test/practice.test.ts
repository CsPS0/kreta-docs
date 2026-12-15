import { describe, expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkPractice, loadPractice, type Practice } from "../src/practice.ts";

const root = join(import.meta.dir, "..", "..", "..");
const practiceDir = join(root, "data", "practice");

function clonePractice(p: Practice): Practice {
  return structuredClone(p);
}

describe("practice data and validator", () => {
  test("data/practice loads cleanly and has no validation errors", () => {
    const p = loadPractice(practiceDir);
    expect(checkPractice(p)).toEqual([]);
    expect(p.accounts).toHaveLength(7);
    expect(p.people.map((x) => x.id).sort()).toEqual(["anna", "bence", "ede", "lili", "mate"]);

    const anna = p.people.find((x) => x.id === "anna")!;
    expect(anna.messages.filter((m) => m.folder === "inbox")).toHaveLength(12);
    expect(anna.messages.filter((m) => m.folder === "sent")).toHaveLength(3);
    expect(anna.messages.filter((m) => m.folder === "deleted")).toHaveLength(2);

    const bence = p.people.find((x) => x.id === "bence")!;
    expect(bence.grades.some((g) => g.kind === "Szazalekos")).toBe(true);
    expect(bence.grades.some((g) => g.kind === "Szoveges")).toBe(true);
    expect(new Set(bence.grades.map((g) => g.weight).filter(Boolean))).toEqual(new Set([50, 100, 200]));

    const lili = p.people.find((x) => x.id === "lili")!;
    expect(lili.absences).toHaveLength(60);
    expect(new Set(lili.absences.map((a) => a.state))).toEqual(new Set(["Igazolt", "Igazolando", "Igazolatlan"]));
    expect(lili.absences.some((a) => (a.delayMinutes ?? 0) > 0)).toBe(true);

    const ede = p.people.find((x) => x.id === "ede")!;
    expect(ede.grades).toEqual([]);
    expect(ede.timetable).toEqual([]);
    expect(ede.email).toBeUndefined();
    expect(ede.phone).toBeUndefined();
    expect(ede.bankAccount).toBeUndefined();
  });

  test("checkPractice catches unknown subject, bad bell time, unmatched absence, non-school grade day, and bad educationId", () => {
    const base = loadPractice(practiceDir);

    const badSubj = clonePractice(base);
    badSubj.people[0]!.grades.push({
      date: "2026-10-06",
      subject: "NemLetezoTargy",
      teacher: "Dr. Számoló Szilárd",
      kind: "Osztalyzat",
      value: 5,
      text: "Jeles (5)",
      weight: 100,
    });
    expect(checkPractice(badSubj).some((e) => e.includes("NemLetezoTargy"))).toBe(true);

    const badBell = clonePractice(base);
    badBell.people[0]!.timetable[0]!.period = 99;
    expect(checkPractice(badBell).some((e) => e.includes("99"))).toBe(true);

    const badAbsence = clonePractice(base);
    badAbsence.people[0]!.absences.push({
      date: "2026-11-09",
      period: 7,
      subject: "Matematika",
      teacher: "Dr. Számoló Szilárd",
      state: "Igazolando",
    });
    expect(checkPractice(badAbsence).some((e) => e.toLowerCase().includes("timetable"))).toBe(true);

    const badGradeDay = clonePractice(base);
    badGradeDay.people[0]!.grades.push({
      date: "2026-10-28", // Autumn break
      subject: "Matematika",
      teacher: "Dr. Számoló Szilárd",
      kind: "Osztalyzat",
      value: 5,
      text: "Jeles (5)",
      weight: 100,
    });
    expect(checkPractice(badGradeDay).some((e) => e.includes("2026-10-28"))).toBe(true);

    const badEduId = clonePractice(base);
    badEduId.people[0]!.educationId = "71234567890";
    expect(checkPractice(badEduId).some((e) => e.includes("0000000"))).toBe(true);
  });

  test("bun run check fails when a practice file is broken", () => {
    const work = mkdtempSync(join(tmpdir(), "kreta-practice-check-"));
    try {
      const dataCopy = join(work, "data");
      cpSync(join(root, "data"), dataCopy, { recursive: true });
      const annaFile = join(dataCopy, "practice", "people", "anna.yaml");
      const content = readFileSync(annaFile, "utf8").replace(/educationId:\s*"?\d+"?/, 'educationId: "79999999999"');
      writeFileSync(annaFile, content, "utf8");

      const res = Bun.spawnSync(["bun", "run", join(root, "packages", "schema", "src", "cli.ts"), "--data", dataCopy]);
      expect(res.exitCode).toBe(1);
      expect(res.stderr.toString()).toContain("0000000");
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});
