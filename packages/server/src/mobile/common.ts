import { confidenceOf } from "@kreta-docs/schema";
import { gyakorloHeader, practiceError } from "../answer.ts";
import { addDays, dayStart, intoSchoolYear, readDate, type Clock } from "../clock.ts";
import type { Call } from "../handler.ts";
import type { Calendar, Person, Practice } from "../practice.ts";

/** Filters items so `dateOf(item)` lies in `[from, to)` (end excluded). */
export function inRange<T>(
  items: T[],
  from: Date | undefined,
  to: Date | undefined,
  dateOf: (item: T) => Date,
): T[] {
  return items.filter((item) => {
    const t = dateOf(item).getTime();
    if (from && t < from.getTime()) return false;
    if (to && t >= to.getTime()) return false;
    return true;
  });
}

/** Case-insensitive single query parameter lookup. */
export function getQuery(query: URLSearchParams, name: string): string | undefined {
  const target = name.toLowerCase();
  for (const [k, v] of query.entries()) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

/** Case-insensitive multi-value query parameter lookup. */
export function getQueryAll(query: URLSearchParams, name: string): string[] {
  const target = name.toLowerCase();
  const out: string[] = [];
  for (const [k, v] of query.entries()) {
    if (k.toLowerCase() === target) out.push(v);
  }
  return out;
}

/** Parses optional datumTol / datumIg range; missing datumIg defaults to the end of clock.today. */
export function parseDateRange(
  query: URLSearchParams,
  clock: Clock,
): { from?: Date; to: Date } | { error: Response } {
  const rawFrom = getQuery(query, "datumTol");
  const rawTo = getQuery(query, "datumIg");

  let from: Date | undefined;
  if (rawFrom !== undefined && rawFrom !== "") {
    from = readDate(rawFrom);
    if (!from) {
      return { error: practiceError(400, "ervenytelen-datum", `Érvénytelen datumTol érték: "${rawFrom}".`) };
    }
  }

  let to: Date;
  if (rawTo !== undefined && rawTo !== "") {
    const parsed = readDate(rawTo);
    if (!parsed) {
      return { error: practiceError(400, "ervenytelen-datum", `Érvénytelen datumIg érték: "${rawTo}".`) };
    }
    to = parsed;
  } else {
    to = new Date(dayStart(addDays(clock.today, 1)));
  }

  return { ...(from ? { from } : {}), to };
}

/** Looks up the fictional person belonging to the authenticated account; clears all lists under the ures situation. */
export function personOf(call: Call, practice: Practice): Person {
  const id = call.account?.person;
  const person = practice.people.find((p) => p.id === id) ?? practice.people[0];
  if (!person) throw new Error("No practice people loaded.");
  if (call.situation === "ures") {
    return {
      ...person,
      timetable: [],
      topics: [],
      grades: [],
      classAverages: [],
      absences: [],
      homework: [],
      tests: [],
      notes: [],
      notices: [],
      receptions: [],
      messages: [],
    };
  }
  return person;
}

/** Returns 1-based index of a person for deterministic ID generation. */
export function personIndex(person: Person, practice: Practice): number {
  const idx = practice.people.findIndex((p) => p.id === person.id);
  return idx >= 0 ? idx + 1 : 1;
}

/** Deterministic class group Uid for a person. */
export function classGroupUid(person: Person, practice: Practice): string {
  return String(400100 + personIndex(person, practice));
}

/** Builds a MobilLeiro object. */
export function leiro(uid: string, nev: string, leiras: string) {
  return { Uid: uid, Nev: nev, Leiras: leiras };
}

/** Builds a MobilTantargy object from the calendar subject list. */
export function subjectObj(subjectName: string, calendar: Calendar) {
  const found = calendar.subjects.find((s) => s.name === subjectName);
  const id = found?.id ?? "200099";
  const category = found?.category ?? "egyeb";
  const categoryName = found?.categoryName ?? subjectName;
  const sortIndex = found?.sortIndex ?? 99;
  return {
    Uid: id,
    Nev: subjectName,
    Kategoria: leiro(`${1010 + sortIndex},${category}`, category, categoryName),
    SortIndex: sortIndex,
  };
}

/** Rounds a number to two decimal places. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Standard X-Gyakorlo header for answers sourced from data/practice people. */
export function peopleHeader(call: Call, dataset: Parameters<typeof confidenceOf>[1]): Record<string, string> {
  return {
    "X-Gyakorlo": gyakorloHeader({
      source: "szemelyek",
      confidence: confidenceOf(call.endpoint, dataset),
      assumed: call.endpoint.address === "assumed",
    }),
  };
}

/** Shifts a date inside the practice school year forward by `shift` days (multiple of 364) if clock.today is outside. */
export function shiftForClock(day: string, clockToday: string): string {
  const { shift } = intoSchoolYear(clockToday);
  return shift === 0 ? day : addDays(day, shift);
}
