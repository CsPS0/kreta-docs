import type { Dataset, Group } from "@kreta-docs/schema";
import { GROUP_ORDER } from "@/lib/groups";

/** Every project was read, also one without an endpoint. A description counts when an endpoint comes from it. */
export function siteCounts(ds: Dataset): { endpoints: number; projects: number; sources: number } {
  const cited = new Set(ds.endpoints.flatMap((e) => e.sources));
  return { endpoints: ds.endpoints.length, projects: ds.apps.length, sources: cited.size };
}

export type Completeness = { group: Group; total: number; described: number; sampled: number; errors: number };

/** Per group: how many endpoints have a description, a known response and their own errors. */
export function completeness(ds: Dataset): Completeness[] {
  return groupCounts(ds).map(({ group, count }) => {
    const inGroup = ds.endpoints.filter((e) => e.group === group);
    const having = (has: (e: Dataset["endpoints"][number]) => boolean) => inGroup.filter(has).length;
    return {
      group,
      total: count,
      described: having((e) => Boolean(e.summary)),
      sampled: having((e) => e.operations.some((o) => o.response !== undefined)),
      errors: having((e) => e.operations.some((o) => o.errors.length > 0)),
    };
  });
}

/** The newest code that uses the endpoint: the read version's date and the project, if any project uses it. */
export function newestUse(endpoint: Dataset["endpoints"][number], ds: Dataset): { date: string; name: string } | undefined {
  const using = new Set(endpoint.usage.map((u) => u.app));
  return ds.apps
    .filter((a) => using.has(a.slug) && a.lastActive)
    .map((a) => ({ date: a.lastActive, name: a.name }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, "hu"))[0];
}

/** Groups that have endpoints, in the site's order. */
export function groupCounts(ds: Dataset): { group: Group; count: number }[] {
  return GROUP_ORDER
    .map((group) => ({ group, count: ds.endpoints.filter((e) => e.group === group).length }))
    .filter(({ count }) => count > 0);
}
