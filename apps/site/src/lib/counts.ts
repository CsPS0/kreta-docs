import type { Dataset, Group } from "@kreta-docs/schema";
import { GROUP_ORDER } from "@/lib/groups";

/** Every project was read, also one without an endpoint. A description counts when an endpoint comes from it. */
export function siteCounts(ds: Dataset): { endpoints: number; projects: number; sources: number } {
  const cited = new Set(ds.endpoints.flatMap((e) => e.sources));
  return { endpoints: ds.endpoints.length, projects: ds.apps.length, sources: cited.size };
}

/** Groups that have endpoints, in the site's order. */
export function groupCounts(ds: Dataset): { group: Group; count: number }[] {
  return GROUP_ORDER
    .map((group) => ({ group, count: ds.endpoints.filter((e) => e.group === group).length }))
    .filter(({ count }) => count > 0);
}
