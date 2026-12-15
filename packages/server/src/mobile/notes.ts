import type { Dataset } from "@kreta-docs/schema";
import { jsonAnswer, practiceError } from "../answer.ts";
import { dayStart, dayTime } from "../clock.ts";
import type { Answerer, Call } from "../handler.ts";
import type { Person, Practice } from "../practice.ts";
import { classGroupUid, inRange, leiro, parseDateRange, peopleHeader, personOf } from "./common.ts";

function buildNotes(person: Person, practice: Practice) {
  const groupUid = classGroupUid(person, practice);
  return person.notes.map((n, i) => ({
    Uid: n.id,
    Cim: n.title,
    Datum: dayStart(n.date),
    KeszitoTanarNeve: n.teacher,
    KeszitesDatuma: dayTime(n.date, "10:00"),
    OsztalyCsoport: { Uid: groupUid },
    Tartalom: n.text,
    TartalomFormazott: `<p>${n.text}</p>`,
    Tipus: leiro(`${1 + i},Feljegyzes`, "Feljegyzes", n.type),
  }));
}

function buildNotices(person: Person) {
  return person.notices.map((n) => ({
    Uid: n.id,
    Cim: n.title,
    Tartalom: `<p>${n.text}</p>`,
    ErvenyessegKezdete: dayStart(n.validFrom),
    ErvenyessegVege: dayStart(n.validTo),
    RogzitoNeve: n.author,
  }));
}

export function registerNoteAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  map.set("GET mobile/sajat-feljegyzesek", (call: Call) => {
    const range = parseDateRange(call.query, call.clock);
    if ("error" in range) return range.error;
    const person = personOf(call, practice);
    const items = buildNotes(person, practice);
    const filtered = inRange(items, range.from, range.to, (item) => new Date(item.Datum));
    return jsonAnswer(filtered, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-feljegyzesek-id", (call: Call) => {
    const person = personOf(call, practice);
    const found = buildNotes(person, practice).find((item) => item.Uid === call.params.id);
    if (!found) {
      return practiceError(404, "nem-talalhato", "A feljegyzés nem található.", peopleHeader(call, dataset));
    }
    return jsonAnswer(found, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-faliujsagelemek", (call: Call) => {
    const range = parseDateRange(call.query, call.clock);
    if ("error" in range) return range.error;
    const person = personOf(call, practice);
    const items = buildNotices(person);
    const filtered = inRange(items, range.from, range.to, (item) => new Date(item.ErvenyessegKezdete));
    return jsonAnswer(filtered, 200, peopleHeader(call, dataset));
  });
}
