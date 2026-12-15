import type { Dataset } from "@kreta-docs/schema";
import { jsonAnswer, practiceError } from "../answer.ts";
import { dayStart, dayTime } from "../clock.ts";
import type { Answerer, Call } from "../handler.ts";
import type { Person, Practice } from "../practice.ts";
import {
  classGroupUid,
  getQuery,
  inRange,
  leiro,
  parseDateRange,
  peopleHeader,
  personIndex,
  personOf,
  round2,
  subjectObj,
} from "./common.ts";

function gradeTypeMeta(type: "evkozi" | "felevi" | "evvegi" | undefined) {
  if (type === "felevi") return leiro("1519,felevi_jegy_ertekeles", "felevi_jegy_ertekeles", "Félévi jegy/értékelés");
  if (type === "evvegi") return leiro("1520,evvegi_jegy_ertekeles", "evvegi_jegy_ertekeles", "Év végi jegy/értékelés");
  return leiro("1518,evkozi_jegy_ertekeles", "evkozi_jegy_ertekeles", "Évközi jegy/értékelés");
}

function gradeKindMeta(kind: "Osztalyzat" | "Szazalekos" | "Szoveges") {
  if (kind === "Szazalekos") return leiro("2,Szazalekos", "Szazalekos", "Százalékos");
  if (kind === "Szoveges") return leiro("3,Szoveges", "Szoveges", "Szöveges");
  return leiro("1,Osztalyzat", "Osztalyzat", "Osztályzat");
}

function slugCode(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function buildEvaluations(person: Person, practice: Practice) {
  const pIdx = personIndex(person, practice);
  const groupUid = classGroupUid(person, practice);

  return person.grades.map((g, i) => {
    const uid = `${9000000 + pIdx * 1000 + i + 1},Ertekeles`;
    const rogzites = dayStart(g.date);
    const keszites = dayTime(g.date, "09:15");
    return {
      Uid: uid,
      RogzitesDatuma: rogzites,
      KeszitesDatuma: keszites,
      Tantargy: subjectObj(g.subject, practice.calendar),
      ...(g.theme ? { Tema: g.theme } : {}),
      Tipus: gradeTypeMeta(g.type),
      ...(g.mode ? { Mod: leiro(`${2000 + i},${slugCode(g.mode)}`, slugCode(g.mode), g.mode) } : {}),
      ErtekFajta: gradeKindMeta(g.kind),
      ErtekeloTanarNeve: g.teacher,
      Jelleg: "Ertekeles",
      ...(g.value !== undefined ? { SzamErtek: g.value } : {}),
      SzovegesErtek: g.text,
      ...(g.weight !== undefined ? { SulySzazalekErteke: g.weight } : {}),
      OsztalyCsoport: { Uid: groupUid },
      SortIndex: i,
    };
  });
}

function computeSubjectAverages(person: Person, practice: Practice) {
  const bySubject = new Map<string, Person["grades"]>();
  for (const g of person.grades) {
    if (g.kind !== "Osztalyzat" || g.value === undefined) continue;
    if (g.type === "felevi" || g.type === "evvegi") continue;
    const arr = bySubject.get(g.subject) ?? [];
    arr.push(g);
    bySubject.set(g.subject, arr);
  }

  const out: Array<Record<string, unknown>> = [];
  for (const [subjectName, list] of bySubject) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    let sumWeighted = 0;
    let sumWeights = 0;
    const points: Array<{ Atlag: number; Datum: string }> = [];

    for (const g of sorted) {
      const weight = g.weight ?? 100;
      sumWeighted += g.value! * weight;
      sumWeights += weight;
      points.push({
        Atlag: round2(sumWeighted / sumWeights),
        Datum: dayStart(g.date),
      });
    }

    const subj = subjectObj(subjectName, practice.calendar);
    out.push({
      Uid: `${subj.Uid},TantargyAtlag`,
      Tantargy: subj,
      Atlag: round2(sumWeighted / sumWeights),
      AtlagAlakulasaIdoFuggvenyeben: points,
      SulyozottOsztalyzatOsszege: round2(sumWeighted / 100),
      SulyozottOsztalyzatSzama: round2(sumWeights / 100),
      SortIndex: subj.SortIndex,
    });
  }

  return out;
}

export function registerGradeAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  map.set("GET mobile/sajat-ertekelesek", (call: Call) => {
    const range = parseDateRange(call.query, call.clock);
    if ("error" in range) return range.error;
    const person = personOf(call, practice);
    const items = buildEvaluations(person, practice);
    const filtered = inRange(items, range.from, range.to, (e) => new Date(e.RogzitesDatuma));
    return jsonAnswer(filtered, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-ertekelesek-id", (call: Call) => {
    const person = personOf(call, practice);
    const items = buildEvaluations(person, practice);
    const found = items.find((e) => e.Uid === call.params.id);
    if (!found) return practiceError(404, "nem-talalhato", "Az értékelés nem található.", peopleHeader(call, dataset));
    return jsonAnswer(found, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-ertekelesek-bizonyitvany", (call: Call) => {
    const person = personOf(call, practice);
    const items = buildEvaluations(person, practice).filter(
      (e) => e.Tipus.Nev === "felevi_jegy_ertekeles" || e.Tipus.Nev === "evvegi_jegy_ertekeles",
    );
    return jsonAnswer(items, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-ertekelesek-nembizonyitvany", (call: Call) => {
    const person = personOf(call, practice);
    const items = buildEvaluations(person, practice).filter(
      (e) => e.Tipus.Nev !== "felevi_jegy_ertekeles" && e.Tipus.Nev !== "evvegi_jegy_ertekeles",
    );
    return jsonAnswer(items, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-ertekelesek-atlagok-tantargyiatlagok", (call: Call) => {
    const person = personOf(call, practice);
    return jsonAnswer(computeSubjectAverages(person, practice), 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-ertekelesek-atlagok-osztalyatlagok", (call: Call) => {
    const person = personOf(call, practice);
    const subjectFilter = getQuery(call.query, "tantargyUid");
    const studentAvgs = computeSubjectAverages(person, practice);
    const bySubj = new Map(studentAvgs.map((a) => [(a.Tantargy as { Uid: string }).Uid, a.Atlag as number]));

    const result = person.classAverages
      .map((ca) => {
        const subj = subjectObj(ca.subject, practice.calendar);
        const studentAvg = bySubj.get(subj.Uid);
        return {
          Uid: `${subj.Uid},TantargyAtlag`,
          Tantargy: subj,
          ...(studentAvg !== undefined ? { TanuloAtlag: studentAvg } : {}),
          OsztalyCsoportAtlag: ca.classAverage,
          ...(studentAvg !== undefined
            ? { OsztalyCsoportAtlagtolValoElteres: round2(studentAvg - ca.classAverage) }
            : {}),
        };
      })
      .filter((row) => !subjectFilter || row.Tantargy.Uid === subjectFilter);

    return jsonAnswer(result, 200, peopleHeader(call, dataset));
  });
}
