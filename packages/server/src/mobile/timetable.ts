import type { Dataset } from "@kreta-docs/schema";
import { dayInHungary } from "@kreta-docs/schema";
import { jsonAnswer, practiceError } from "../answer.ts";
import { addDays, dayStart, dayTime, intoSchoolYear, weekdayOf } from "../clock.ts";
import type { Answerer, Call } from "../handler.ts";
import { isSchoolDay, type Person, type Practice } from "../practice.ts";
import {
  classGroupUid,
  getQuery,
  inRange,
  leiro,
  parseDateRange,
  peopleHeader,
  personIndex,
  personOf,
  subjectObj,
} from "./common.ts";

const MAX_RANGE_MS = 42 * 86_400_000;

function holidayOrBreakTitle(schoolDay: string, practice: Practice): string | undefined {
  const b = practice.calendar.breaks.find((x) => schoolDay >= x.from && schoolDay <= x.to);
  if (b) return b.name;
  const h = practice.calendar.holidays.find((x) => x.date === schoolDay);
  if (h) return h.name;
  return undefined;
}

type MobilOraItem = { Uid: string; KezdetIdopont: string } & Record<string, unknown>;

function buildDayItems(person: Person, actualDay: string, practice: Practice): MobilOraItem[] {
  if (person.timetable.length === 0) return [];
  const pIdx = personIndex(person, practice);
  const groupUid = classGroupUid(person, practice);
  const { day: schoolDay } = intoSchoolYear(actualDay);

  if (
    schoolDay < practice.calendar.schoolYear.firstDay ||
    schoolDay > practice.calendar.schoolYear.lastDay ||
    weekdayOf(schoolDay) > 5
  ) {
    return [];
  }

  const eventTitle = holidayOrBreakTitle(schoolDay, practice);
  if (eventTitle) {
    const dayIso = dayStart(actualDay);
    return [
      {
        Uid: `${pIdx}${actualDay.replaceAll("-", "")}00,TanevRendjeEsemeny`,
        Datum: dayIso,
        KezdetIdopont: dayIso,
        VegIdopont: dayIso,
        Nev: eventTitle,
        Tipus: leiro("2,TanevRendjeEsemeny", "TanevRendjeEsemeny", "Tanév rendje esemény"),
        IsTanuloHaziFeladatEnabled: false,
        IsHaziFeladatMegoldva: false,
        IsDigitalisOra: false,
        Letrehozas: "2026-08-28T09:00:00",
        UtolsoModositas: dayIso,
      },
    ];
  }

  if (!isSchoolDay(schoolDay, practice.calendar)) return [];

  const dow = weekdayOf(schoolDay);
  const lessons = person.timetable
    .filter((l) => l.weekday === dow)
    .sort((a, b) => a.period - b.period);

  const topicsBySubj = new Map(person.topics.map((t) => [t.subject, t.items]));

  return lessons.map((lesson) => {
    const bell = practice.calendar.bellTimes.find((b) => b.number === lesson.period) ?? {
      number: lesson.period,
      start: "08:00",
      end: "08:45",
    };
    const dayIso = dayStart(actualDay);
    const startIso = dayTime(actualDay, bell.start);
    const endIso = dayTime(actualDay, bell.end);
    const absent = person.absences.some((a) => a.date === schoolDay && a.period === lesson.period);
    const hw = person.homework.find((h) => h.assignedDate === schoolDay && h.subject === lesson.subject);
    const szam = person.tests.find((t) => t.date === schoolDay && t.period === lesson.period);
    const topicItems = topicsBySubj.get(lesson.subject);
    const tema = topicItems && topicItems.length > 0 ? topicItems[(lesson.period + dow) % topicItems.length] : undefined;

    return {
      Uid: `${pIdx}${actualDay.replaceAll("-", "")}${String(lesson.period).padStart(2, "0")},TanitasiOra`,
      Datum: dayIso,
      KezdetIdopont: startIso,
      VegIdopont: endIso,
      Nev: lesson.subject,
      Oraszam: lesson.period,
      OraEvesSorszama: lesson.period + dow * 4,
      OsztalyCsoport: { Uid: groupUid, Nev: person.className },
      TanarNeve: lesson.teacher,
      Tantargy: subjectObj(lesson.subject, practice.calendar),
      ...(tema ? { Tema: tema } : {}),
      TeremNeve: lesson.room,
      Tipus: leiro("1,TanitasiOra", "TanitasiOra", "Tanítási óra"),
      TanuloJelenlet: absent
        ? leiro("2,Hianyzas", "Hianyzas", "Hiányzás")
        : leiro("1,Jelenlet", "Jelenlet", "Jelenlét"),
      Allapot: lesson.cancelled
        ? leiro("2,Elmaradt", "Elmaradt", "Elmaradt")
        : leiro("1,Megtartott", "Megtartott", "Megtartott"),
      ...(lesson.substituteTeacher ? { HelyettesTanarNeve: lesson.substituteTeacher } : {}),
      ...(hw ? { HaziFeladatUid: hw.id } : {}),
      ...(szam ? { BejelentettSzamonkeresUid: szam.id } : {}),
      IsTanuloHaziFeladatEnabled: false,
      IsHaziFeladatMegoldva: hw?.solved ?? false,
      Csatolmanyok: [],
      IsDigitalisOra: false,
      DigitalisTamogatoEszkozTipusList: [],
      Letrehozas: "2026-08-28T09:00:00",
      UtolsoModositas: endIso,
    };
  });
}

export function registerTimetableAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  map.set("GET mobile/sajat-orarendelemek", (call: Call) => {
    const range = parseDateRange(call.query, call.clock);
    if ("error" in range) return range.error;
    const from = range.from ?? new Date(dayStart(call.clock.today));
    const to = range.to;

    if (to.getTime() - from.getTime() > MAX_RANGE_MS) {
      return practiceError(
        400,
        "tul-hosszu-idoszak",
        "Az órarend legfeljebb 42 napos időszakra kérhető le.",
        peopleHeader(call, dataset),
      );
    }

    const person = personOf(call, practice);
    if (person.timetable.length === 0) {
      return jsonAnswer([], 200, peopleHeader(call, dataset));
    }

    const startDay = dayInHungary(from);
    const endDay = dayInHungary(new Date(Math.max(from.getTime(), to.getTime() - 1)));
    const items: ReturnType<typeof buildDayItems> = [];
    for (let day = startDay; day <= endDay; day = addDays(day, 1)) {
      items.push(...buildDayItems(person, day, practice));
    }

    const filtered = inRange(items, from, to, (item) => new Date(item.KezdetIdopont));
    return jsonAnswer(filtered, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-orarendelem", (call: Call) => {
    const uid = getQuery(call.query, "orarendElemUid");
    if (!uid) {
      return practiceError(400, "hianyzo-param", "Hiányzik az orarendElemUid paraméter.", peopleHeader(call, dataset));
    }
    const person = personOf(call, practice);
    const pIdx = personIndex(person, practice);
    const m = new RegExp(`^${pIdx}(\\d{4})(\\d{2})(\\d{2})\\d{2},(TanitasiOra|TanevRendjeEsemeny)$`).exec(uid);
    if (!m) {
      return practiceError(404, "nem-talalhato", "Az órarendi elem nem található.", peopleHeader(call, dataset));
    }
    const day = `${m[1]}-${m[2]}-${m[3]}`;
    const found = buildDayItems(person, day, practice).find((item) => item.Uid === uid);
    if (!found) {
      return practiceError(404, "nem-talalhato", "Az órarendi elem nem található.", peopleHeader(call, dataset));
    }
    return jsonAnswer(found, 200, peopleHeader(call, dataset));
  });
}
