import type { Dataset } from "@kreta-docs/schema";
import type { Answerer } from "../handler.ts";
import type { Practice } from "../practice.ts";
import { registerAbsenceAnswerers } from "./absences.ts";
import { registerFileAnswerers } from "./files.ts";
import { registerGradeAnswerers } from "./grades.ts";
import { registerHomeworkAnswerers } from "./homework.ts";
import { registerNoteAnswerers } from "./notes.ts";
import { registerReceptionAnswerers } from "./receptions.ts";
import { registerSchoolYearAnswerers } from "./school-year.ts";
import { registerStudentAnswerers } from "./student.ts";
import { registerTimetableAnswerers } from "./timetable.ts";

export { inRange } from "./common.ts";
export { buildSmallPdf, pdfResponse } from "./files.ts";

/** Builds all mobile API (and related global/eadmin read) answerers from data/practice. */
export function createMobileAnswerers(practice: Practice, dataset: Dataset): Map<string, Answerer> {
  const map = new Map<string, Answerer>();
  registerGradeAnswerers(map, practice, dataset);
  registerTimetableAnswerers(map, practice, dataset);
  registerAbsenceAnswerers(map, practice, dataset);
  registerHomeworkAnswerers(map, practice, dataset);
  registerNoteAnswerers(map, practice, dataset);
  registerReceptionAnswerers(map, practice, dataset);
  registerSchoolYearAnswerers(map, practice, dataset);
  registerStudentAnswerers(map, practice, dataset);
  registerFileAnswerers(map, dataset);
  return map;
}
