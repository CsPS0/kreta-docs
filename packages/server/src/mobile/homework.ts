import type { Dataset } from "@kreta-docs/schema";
import { jsonAnswer, practiceError } from "../answer.ts";
import { readJsonBody, type Changes } from "../changes.ts";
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
  personOf,
  subjectObj,
} from "./common.ts";

function buildHomework(person: Person, practice: Practice, changes?: Changes) {
  const groupUid = classGroupUid(person, practice);
  return person.homework.map((hw, i) => ({
    Uid: hw.id,
    Tantargy: subjectObj(hw.subject, practice.calendar),
    TantargyNeve: hw.subject,
    RogzitoTanarNeve: hw.teacher,
    Szoveg: `<p>${hw.text}</p>`,
    FeladasDatuma: dayStart(hw.assignedDate),
    HataridoDatuma: dayStart(hw.dueDate),
    RogzitesIdopontja: dayTime(hw.assignedDate, "08:50"),
    IsTanarRogzitette: true,
    IsTanuloHaziFeladatEnabled: false,
    IsMegoldva: changes?.solvedHomework.get(hw.id) ?? hw.solved ?? false,
    IsBeadhato: false,
    IsCsatolasEngedelyezes: false,
    Csatolmanyok: hw.attachmentName
      ? [{ Uid: `${700000 + i + 1}`, Nev: hw.attachmentName, Tipus: "pdf" }]
      : [],
    OsztalyCsoport: { Uid: groupUid },
  }));
}

function buildTests(person: Person, practice: Practice) {
  const groupUid = classGroupUid(person, practice);
  return person.tests.map((t, i) => ({
    Uid: t.id,
    Datum: dayStart(t.date),
    BejelentesDatuma: dayTime(t.announcedDate, "08:00"),
    RogzitoTanarNeve: t.teacher,
    OrarendiOraOraszama: t.period,
    Tantargy: subjectObj(t.subject, practice.calendar),
    TantargyNeve: t.subject,
    Temaja: t.theme,
    Modja: leiro(`${2100 + i},szamonkeres`, "szamonkeres", t.mode),
    OsztalyCsoport: { Uid: groupUid },
  }));
}

export function registerHomeworkAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  map.set("GET mobile/sajat-hazifeladatok", (call: Call) => {
    const rawFrom = getQuery(call.query, "datumTol");
    if (!rawFrom) {
      return practiceError(
        500,
        "hianyzo-datumtol",
        "A datumTol paraméter megadása kötelező a házi feladatok lekérésénél.",
        peopleHeader(call, dataset),
      );
    }
    const range = parseDateRange(call.query, call.clock);
    if ("error" in range) return range.error;
    const rawTo = getQuery(call.query, "datumIg");
    if (
      call.situation === "hosszu-hazi" &&
      rawTo !== undefined &&
      rawTo !== "" &&
      range.from &&
      range.to.getTime() - range.from.getTime() > 21 * 86_400_000
    ) {
      return practiceError(
        400,
        "hosszu-hazi",
        "A házi feladatok időszaka legfeljebb 21 nap lehet.",
        peopleHeader(call, dataset),
      );
    }
    const person = personOf(call, practice);
    const items = buildHomework(person, practice, call.changes);
    const filtered = inRange(items, range.from, range.to, (item) => new Date(item.FeladasDatuma));
    return jsonAnswer(filtered, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-hazifeladatok-id", (call: Call) => {
    const person = personOf(call, practice);
    const found = buildHomework(person, practice, call.changes).find((item) => item.Uid === call.params.id);
    if (!found) {
      return practiceError(404, "nem-talalhato", "A házi feladat nem található.", peopleHeader(call, dataset));
    }
    return jsonAnswer(found, 200, peopleHeader(call, dataset));
  });

  map.set("POST mobile/sajat-hazifeladatok-megoldva", async (call: Call) => {
    const body = await readJsonBody(call.request);
    if ("error" in body) return body.error;
    const { IsMegoldva, TanarHaziFeladatUid } = body.data;
    if (typeof IsMegoldva !== "boolean") {
      return practiceError(400, "hianyzo-mezo", "Hiányzik vagy hibás a(z) IsMegoldva mező.");
    }
    if (typeof TanarHaziFeladatUid !== "string" || TanarHaziFeladatUid.trim() === "") {
      return practiceError(400, "hianyzo-mezo", "Hiányzik vagy hibás a(z) TanarHaziFeladatUid mező.");
    }
    call.changes.solvedHomework.set(TanarHaziFeladatUid, IsMegoldva);
    return new Response(null, { status: 200, headers: peopleHeader(call, dataset) });
  });

  map.set("GET mobile/sajat-bejelentettszamonkeresek", (call: Call) => {
    const range = parseDateRange(call.query, call.clock);
    if ("error" in range) return range.error;
    const person = personOf(call, practice);
    const items = buildTests(person, practice);
    const filtered = inRange(items, range.from, range.to, (item) => new Date(item.Datum));
    return jsonAnswer(filtered, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-bejelentettszamonkeresek-id", (call: Call) => {
    const person = personOf(call, practice);
    const found = buildTests(person, practice).find((item) => item.Uid === call.params.id);
    if (!found) {
      return practiceError(404, "nem-talalhato", "A számonkérés nem található.", peopleHeader(call, dataset));
    }
    return jsonAnswer(found, 200, peopleHeader(call, dataset));
  });
}
