import type { Dataset } from "@kreta-docs/schema";
import { jsonAnswer } from "../answer.ts";
import { addDays, dayStart } from "../clock.ts";
import type { Answerer, Call } from "../handler.ts";
import type { Practice } from "../practice.ts";
import { classGroupUid, leiro, peopleHeader, personOf } from "./common.ts";

function schoolYearElements(practice: Practice, groupUid: string) {
  const items: Array<Record<string, unknown>> = [];
  let idx = 1;

  for (const h of practice.calendar.holidays) {
    items.push({
      Uid: `${970000 + idx++}`,
      Datum: dayStart(h.date),
      Naptipus: leiro("1,unnepnap", "unnepnap", h.name),
      OsztalyCsoport: { Uid: groupUid },
      OrarendiNapHetirendje: leiro("1,A_het", "A_het", "A hét"),
    });
  }

  for (const b of practice.calendar.breaks) {
    for (let d = b.from; d <= b.to; d = addDays(d, 1)) {
      items.push({
        Uid: `${970000 + idx++}`,
        Datum: dayStart(d),
        Naptipus: leiro("2,szunet", "szunet", b.name),
        OsztalyCsoport: { Uid: groupUid },
        OrarendiNapHetirendje: leiro("1,A_het", "A_het", "A hét"),
      });
    }
  }

  return items;
}

function weeklySchedules(practice: Practice) {
  const weeks: Array<Record<string, unknown>> = [];
  let start = practice.calendar.schoolYear.start;
  for (let w = 1; start <= practice.calendar.schoolYear.lastDay; w++) {
    const end = addDays(start, 6);
    weeks.push({
      Uid: `${980000 + w}`,
      KezdoNapDatuma: dayStart(start),
      VegNapDatuma: dayStart(end),
      HetSorszama: w,
      Tipus: leiro("2,Minden_heten", "Minden_heten", "Minden héten"),
    });
    start = addDays(start, 7);
  }
  return weeks;
}

export function registerSchoolYearAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  const answerElements = (call: Call) => {
    const person = personOf(call, practice);
    if (person.id === "ede" || call.situation === "ures") return jsonAnswer([], 200, peopleHeader(call, dataset));
    return jsonAnswer(schoolYearElements(practice, classGroupUid(person, practice)), 200, peopleHeader(call, dataset));
  };

  map.set("GET mobile/intezmenyek-tanevrendjeelemek", answerElements);
  map.set("GET mobile/sajat-tanevrendjeelemek", answerElements);
  map.set("GET mobile/sajat-intezmenyek-tanevrendjeelemek", answerElements);

  map.set("GET mobile/sajat-intezmenyek-tanevrendje", (call: Call) => {
    const person = personOf(call, practice);
    if (person.id === "ede" || call.situation === "ures") return jsonAnswer([], 200, peopleHeader(call, dataset));
    const days = schoolYearElements(practice, classGroupUid(person, practice)).map((el) => ({
      Datum: el.Datum,
      Naptipus: el.Naptipus,
    }));
    return jsonAnswer(days, 200, peopleHeader(call, dataset));
  });

  const answerWeeks = (call: Call) => {
    const person = personOf(call, practice);
    if (person.id === "ede" || call.situation === "ures") return jsonAnswer([], 200, peopleHeader(call, dataset));
    return jsonAnswer(weeklySchedules(practice), 200, peopleHeader(call, dataset));
  };

  map.set("GET mobile/intezmenyek-hetirendek-orarendi", answerWeeks);
  map.set("GET mobile/sajat-intezmenyek-hetirendek-orarendi", answerWeeks);
}
