import type { Dataset } from "@kreta-docs/schema";
import type { Answerer } from "../handler.ts";
import type { Practice } from "../practice.ts";
import { registerGradeAnswerers } from "./grades.ts";

export { inRange } from "./common.ts";

/** Builds all mobile API (and related global/eadmin read) answerers from data/practice. */
export function createMobileAnswerers(practice: Practice, dataset: Dataset): Map<string, Answerer> {
  const map = new Map<string, Answerer>();
  registerGradeAnswerers(map, practice, dataset);
  return map;
}
