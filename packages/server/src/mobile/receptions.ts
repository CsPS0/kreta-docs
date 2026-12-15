import type { Dataset } from "@kreta-docs/schema";
import { jsonAnswer, practiceError } from "../answer.ts";
import type { Changes } from "../changes.ts";
import { dayStart, dayTime } from "../clock.ts";
import type { Answerer, Call } from "../handler.ts";
import type { Person, Practice } from "../practice.ts";
import { inRange, parseDateRange, peopleHeader, personOf } from "./common.ts";

function teacherUidFor(name: string, practice: Practice): string {
  const found = practice.calendar.teachers.find((t) => t.name === name);
  return String(found?.id ?? 3099);
}

function buildReceptions(person: Person, practice: Practice, changes?: Changes) {
  const byTeacher = new Map<
    string,
    Array<{
      Uid: string;
      KezdoIdopont: string;
      VegIdopont: string;
      JelentkezesHatarido: string;
      IsJelentkezesFeatureEnabled: boolean;
      Terem: { Uid: string; Nev: string };
      Idopontok: Array<{ Uid: string; KezdoIdopont: string; VegIdopont: string; IsJelentkeztem: boolean }>;
    }>
  >();

  person.receptions.forEach((rec, i) => {
    const slotUid = `${rec.id}-1`;
    const kezdet = dayTime(rec.date, rec.start);
    const veg = dayTime(rec.date, rec.end);
    const entry = {
      Uid: rec.id,
      KezdoIdopont: kezdet,
      VegIdopont: veg,
      JelentkezesHatarido: dayStart(rec.date),
      IsJelentkezesFeatureEnabled: true,
      Terem: { Uid: `${450000 + i + 1}`, Nev: rec.room },
      Idopontok: [
        {
          Uid: slotUid,
          KezdoIdopont: kezdet,
          VegIdopont: veg,
          IsJelentkeztem: changes?.bookedSlots.get(slotUid) ?? rec.booked ?? false,
        },
      ],
    };
    const arr = byTeacher.get(rec.teacher) ?? [];
    arr.push(entry);
    byTeacher.set(rec.teacher, arr);
  });

  return [...byTeacher.entries()].map(([teacherName, list]) => ({
    Tanar: { Uid: teacherUidFor(teacherName, practice), Nev: teacherName },
    Fogadoorak: list,
  }));
}

export function registerReceptionAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  map.set("GET mobile/sajat-fogadoorak", (call: Call) => {
    const range = parseDateRange(call.query, call.clock);
    if ("error" in range) return range.error;
    const person = personOf(call, practice);
    const groups = buildReceptions(person, practice, call.changes)
      .map((g) => ({
        ...g,
        Fogadoorak: inRange(g.Fogadoorak, range.from, range.to, (f) => new Date(f.KezdoIdopont)),
      }))
      .filter((g) => g.Fogadoorak.length > 0);
    return jsonAnswer(groups, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-fogadoorak-id", (call: Call) => {
    const person = personOf(call, practice);
    const groups = buildReceptions(person, practice, call.changes);
    const flat = groups.flatMap((g) => g.Fogadoorak);
    const found = flat.find((f) => f.Uid === call.params.id);
    if (!found) {
      return practiceError(404, "nem-talalhato", "A fogadóóra nem található.", peopleHeader(call, dataset));
    }
    return jsonAnswer(found, 200, peopleHeader(call, dataset));
  });

  const book = (booked: boolean) => (call: Call) => {
    const id = call.params.id;
    if (!id) {
      return practiceError(400, "hianyzo-mezo", "Hiányzik az időpont azonosítója.");
    }
    call.changes.bookedSlots.set(id, booked);
    return new Response(null, { status: 200, headers: peopleHeader(call, dataset) });
  };

  map.set("POST mobile/sajat-fogadoorak-idopontok-jelentkezesek-id", book(true));
  map.set("POST mobile/fogadoorak-idopontok-jelentkezesek-id", book(true));
  map.set("DELETE mobile/sajat-fogadoorak-idopontok-jelentkezesek-id", book(false));
}
