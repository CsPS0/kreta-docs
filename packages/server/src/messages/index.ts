import type { Dataset } from "@kreta-docs/schema";
import type { Answerer } from "../handler.ts";
import type { Practice } from "../practice.ts";
import { registerInboxAnswerers } from "./inbox.ts";
import { registerRecipientAnswerers } from "./recipients.ts";

/** Builds all eadmin/message answerers from data/practice and per-room changes. */
export function createMessageAnswerers(practice: Practice, dataset: Dataset): Map<string, Answerer> {
  const map = new Map<string, Answerer>();
  registerInboxAnswerers(map, practice, dataset);
  registerRecipientAnswerers(map, practice, dataset);
  return map;
}
