import type { Dataset } from "@kreta-docs/schema";
import { jsonAnswer, practiceError } from "../answer.ts";
import { dayStart, dayTime } from "../clock.ts";
import type { Answerer, Call } from "../handler.ts";
import type { Person, Practice } from "../practice.ts";
import {
  classGroupUid,
  inRange,
  leiro,
  parseDateRange,
  peopleHeader,
  personIndex,
  personOf,
  subjectObj,
} from "./common.ts";

function buildAbsences(person: Person, practice: Practice) {
  const pIdx = personIndex(person, practice);
  const groupUid = classGroupUid(person, practice);

  return person.absences.map((ab, i) => {
    const bell = practice.calendar.bellTimes.find((b) => b.number === ab.period) ?? {
      number: ab.period,
      start: "08:00",
      end: "08:45",
    };
    const kezdo = dayTime(ab.date, bell.start);
    const veg = dayTime(ab.date, bell.end);
    return {
      Uid: `${8500000 + pIdx * 1000 + i + 1}`,
      Tantargy: subjectObj(ab.subject, practice.calendar),
      Ora: {
        KezdoDatum: kezdo,
        VegDatum: veg,
        Oraszam: ab.period,
      },
      Datum: dayStart(ab.date),
      RogzitoTanarNeve: ab.teacher,
      Tipus: ab.delayMinutes
        ? leiro("1501,keses", "keses", "Késés")
        : leiro("1500,hianyzas", "hianyzas", "Hiányzás"),
      Mod: leiro("1,Tanorai_mulasztas", "Tanorai_mulasztas", "Tanórai mulasztás"),
      ...(ab.delayMinutes !== undefined ? { KesesPercben: ab.delayMinutes } : {}),
      KeszitesDatuma: kezdo,
      IgazolasAllapota: ab.state,
      ...(ab.justification
        ? { IgazolasTipusa: leiro("1,Szuloi_igazolas", "Szuloi_igazolas", ab.justification) }
        : {}),
      OsztalyCsoport: { Uid: groupUid },
    };
  });
}

export function registerAbsenceAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  map.set("GET mobile/sajat-mulasztasok", (call: Call) => {
    const range = parseDateRange(call.query, call.clock);
    if ("error" in range) return range.error;
    const person = personOf(call, practice);
    const items = buildAbsences(person, practice);
    const filtered = inRange(items, range.from, range.to, (item) => new Date(item.Datum));
    return jsonAnswer(filtered, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-mulasztasok-id", (call: Call) => {
    const person = personOf(call, practice);
    const found = buildAbsences(person, practice).find((item) => item.Uid === call.params.id);
    if (!found) return practiceError(404, "nem-talalhato", "A mulasztás nem található.", peopleHeader(call, dataset));
    return jsonAnswer(found, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-igazolasok", (call: Call) => {
    const person = personOf(call, practice);
    const pIdx = personIndex(person, practice);
    const justified = person.absences.filter((a) => a.state === "Igazolt");
    const byDate = new Map<string, string>();
    for (const a of justified) {
      if (!byDate.has(a.date)) byDate.set(a.date, a.justification ?? "Szülői igazolás");
    }
    const items = [...byDate.entries()].map(([date, label], i) => ({
      Id: `${860000 + pIdx * 100 + i + 1}`,
      Kezdete: dayStart(date),
      Vege: dayTime(date, "23:59"),
      Tipusa: leiro("2,Igazolas", "Igazolas", label),
      Megjegyzes: label,
    }));
    return jsonAnswer(items, 200, peopleHeader(call, dataset));
  });
}
