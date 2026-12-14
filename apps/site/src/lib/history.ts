import type { Dataset, HistoryEvent } from "@kreta-docs/schema";

export type Kind = HistoryEvent["kind"];

/** A history entry as the pages show it: `apps` holds only projects that have a page of their own. */
export type HistoryItem = Omit<HistoryEvent, "apps"> & { apps: { slug: string; name: string }[] };

/** In the order the filter offers them. */
const KINDS: Kind[] = ["kreta", "api", "app"];

export function historyOf(ds: Dataset): HistoryItem[] {
  const names = new Map(ds.apps.map(({ slug, name }) => [slug, name]));
  return (ds.history ?? []).map((event) => ({
    ...event,
    apps: (event.apps ?? []).flatMap((slug) => {
      const name = names.get(slug);
      return name === undefined ? [] : [{ slug, name }];
    }),
  }));
}

/** The year of an entry, and the id of its heading on the history page. */
export const yearOf = (date: string): string => date.slice(0, 4);
export const yearAnchor = (year: string): string => `ev-${year}`;

export function kindCounts(items: readonly HistoryItem[]): [Kind, number][] {
  return KINDS.map((kind) => [kind, items.filter((item) => item.kind === kind).length]);
}

/** The kinds in an address, for example "?szures=kreta,api". None means all of them. */
export function readKinds(query: string): Kind[] {
  const asked = (new URLSearchParams(query).get("szures") ?? "").split(",");
  return KINDS.filter((kind) => asked.includes(kind));
}

export const writeKinds = (kinds: readonly Kind[]): string =>
  kinds.length === 0 ? "" : `?szures=${KINDS.filter((kind) => kinds.includes(kind)).join(",")}`;

/** The entries of the given kinds under their years, in the order they come in. */
export function byYear(items: readonly HistoryItem[], kinds: readonly Kind[]): { year: string; items: HistoryItem[] }[] {
  const years = new Map<string, HistoryItem[]>();
  for (const item of items) {
    if (kinds.length > 0 && !kinds.includes(item.kind)) continue;
    const year = yearOf(item.date);
    years.set(year, [...(years.get(year) ?? []), item]);
  }
  return [...years].map(([year, items]) => ({ year, items }));
}

/** The day on which most sources were read. The page says it once, and a source only says it if its own differs. */
export function usualReadDay(items: readonly HistoryItem[]): string | undefined {
  const counts = new Map<string, number>();
  for (const { readOn } of items.flatMap((item) => item.sources)) counts.set(readOn, (counts.get(readOn) ?? 0) + 1);
  return [...counts].sort(([, a], [, b]) => b - a)[0]?.[0];
}
