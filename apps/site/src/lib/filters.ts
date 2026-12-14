import type { Confidence, Group, Operation } from "@kreta-docs/schema";
import { GROUP_ORDER } from "./groups";
import { cleanQuery, groupOf, search, shareableQuery, type SearchEntry, type SearchIndex } from "./search";

type Effect = Operation["effect"];

/** What the list is narrowed to. An empty value does not narrow. */
export type Filters = { q: string; app: string; confidence: Confidence | ""; effect: Effect | ""; groups: Group[] };

export const NO_FILTERS: Filters = { q: "", app: "", confidence: "", effect: "", groups: [] };

/** The values that occur in the data, in the order they are offered. */
export type Choices = { apps: SearchIndex["apps"]; confidences: Confidence[]; effects: Effect[]; groups: Group[] };

const CONFIDENCES: Confidence[] = ["verified", "multiple", "single", "old"];
const EFFECTS: Effect[] = ["read", "write", "unknown"];

export function choicesOf({ endpoints, apps }: SearchIndex): Choices {
  return {
    apps,
    confidences: CONFIDENCES.filter((value) => endpoints.some((e) => e.confidence === value)),
    effects: EFFECTS.filter((value) => endpoints.some((e) => e.effects.includes(value))),
    groups: GROUP_ORDER.filter((value) => endpoints.some((e) => groupOf(e) === value)),
  };
}

/** The filters in an address, for example "?q=token&csoport=idp,mobile". Values that do not occur are ignored. */
export function readFilters(query: string, { apps, confidences, effects, groups }: Choices): Filters {
  const params = new URLSearchParams(query);
  const asked = (params.get("csoport") ?? "").split(",");
  return {
    q: params.get("q") ?? "",
    app: apps.find(({ slug }) => slug === params.get("app"))?.slug ?? "",
    confidence: confidences.find((value) => value === params.get("forras")) ?? "",
    effect: effects.find((value) => value === params.get("hatas")) ?? "",
    groups: groups.filter((group) => asked.includes(group)),
  };
}

/** All filters as a query, with the text as it was typed. Not for the page's address: the text may hold a token or a name. */
export function keepFilters({ q, app, confidence, effect, groups }: Filters): string {
  const params = new URLSearchParams();
  const values = { q, app, forras: confidence, hatas: effect, csoport: groups.join(",") };
  for (const [name, value] of Object.entries(values)) if (value) params.set(name, value);
  return params.size > 0 ? `?${params.toString().replaceAll("%2C", ",")}` : "";
}

/** The filters for the page's address and for links. */
export const writeFilters = (index: SearchIndex, filters: Filters): string =>
  keepFilters({ ...filters, q: shareableQuery(index, filters.q) });

/** What is left, and how many each group would have if no group were chosen. */
export function applyFilters(index: SearchIndex, { q, app, confidence, effect, groups }: Filters):
  { endpoints: SearchEntry[]; counts: Map<Group, number> } {
  const place = index.apps.findIndex(({ slug }) => slug === app);
  const byId = new Map(index.endpoints.map((e) => [e.id, e]));
  const found = cleanQuery(q) === "" ? index.endpoints : search(index, q).map((id) => byId.get(id)!);
  const fitting = found.filter((e) =>
    (app === "" || e.apps.includes(place))
    && (confidence === "" || e.confidence === confidence)
    && (effect === "" || e.effects.includes(effect)));

  const counts = new Map<Group, number>();
  for (const e of fitting) counts.set(groupOf(e), (counts.get(groupOf(e)) ?? 0) + 1);
  return { endpoints: groups.length === 0 ? fitting : fitting.filter((e) => groups.includes(groupOf(e))), counts };
}
