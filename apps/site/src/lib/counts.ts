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

export type Year = { year: string; started: number; projects: number; working: number; kreta: number; api: number; app: number };

/**
 * Every year from the first to the last that has anything: the projects whose read version is from that year (and how
 * many of them work today), and the history entries of each kind.
 */
export function yearly(ds: Dataset): Year[] {
  const history = ds.history ?? [];
  const known = [...ds.apps.flatMap((a) => [a.lastActive, a.started ?? ""]), ...history.map((h) => h.date)].map((d) => Number(d.slice(0, 4))).filter((y) => y > 0);
  if (known.length === 0) return [];
  const rows: Year[] = [];
  for (let y = Math.min(...known); y <= Math.max(...known); y++) {
    const year = String(y);
    const apps = ds.apps.filter((a) => a.lastActive.startsWith(year));
    const kind = (k: string) => history.filter((h) => h.date.startsWith(year) && h.kind === k).length;
    rows.push({ year, started: ds.apps.filter((a) => a.started?.startsWith(year)).length, projects: apps.length, working: apps.filter((a) => a.status === "working").length, kreta: kind("kreta"), api: kind("api"), app: kind("app") });
  }
  return rows;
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
