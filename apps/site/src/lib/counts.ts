import type { Dataset, Group } from "@kreta-docs/schema";
import { GROUP_ORDER } from "@/components/groups";

/** A project is an app with at least one known usage. */
export function siteCounts(ds: Dataset): { endpoints: number; projects: number; sources: number } {
  const projects = new Set(ds.endpoints.flatMap((e) => e.usage.map((u) => u.app)));
  return { endpoints: ds.endpoints.length, projects: projects.size, sources: ds.sources.length };
}

/** Groups that have endpoints, in the site's order. */
export function groupCounts(ds: Dataset): { group: Group; count: number }[] {
  return GROUP_ORDER
    .map((group) => ({ group, count: ds.endpoints.filter((e) => e.group === group).length }))
    .filter(({ count }) => count > 0);
}
