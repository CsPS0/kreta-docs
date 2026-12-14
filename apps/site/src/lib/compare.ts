import type { App, Dataset, Endpoint, Usage } from "@kreta-docs/schema";
import { buildIndex } from "./search";

type State = Usage["state"];

/** What a comparison reads. The whole data fits, and so does the small part of it that travels to the browser. */
type Comparable = {
  apps: readonly Pick<App, "slug">[];
  endpoints: readonly (Pick<Endpoint, "id"> & { usage: readonly Pick<Usage, "app" | "state">[] })[];
};

export type CompareRow = { endpoint: string; states: (State | null)[] };

export const MOST_APPS = 6;
export const TOO_MANY = `Legfeljebb ${MOST_APPS} alkalmazás hasonlítható össze`;

/** For an app that uses an endpoint in several ways: what could be a call counts before what is known to be none. */
const STRONGEST_FIRST: State[] = ["called", "unchecked", "defined-only", "docs-only"];

/** The names that stand for an app, each once, in the order they were chosen. */
const knownApps = (slugs: readonly string[], apps: Comparable["apps"]): string[] =>
  [...new Set(slugs)].filter((slug) => apps.some((app) => app.slug === slug));

/** One row for each endpoint that at least one of the apps has; `null` where an app does not have it. */
export function compare(ds: Comparable, apps: readonly string[]): CompareRow[] {
  const chosen = knownApps(apps, ds.apps);
  if (chosen.length > MOST_APPS) throw new Error(TOO_MANY);
  return ds.endpoints
    .map(({ id, usage }) => ({
      endpoint: id,
      states: chosen.map((slug) => {
        const states = usage.filter((u) => u.app === slug).map((u) => u.state);
        return STRONGEST_FIRST.find((state) => states.includes(state)) ?? null;
      }),
    }))
    .filter(({ states }) => states.some((state) => state !== null));
}

export const agree = (states: CompareRow["states"]): boolean => states.every((state) => state === states[0]);

export type CompareData = {
  /** By name. `endpoints` is how many the app has. */
  apps: { slug: string; name: string; endpoints: number }[];
  /** In the order of the endpoint list. */
  endpoints: (Pick<Endpoint, "id" | "path" | "title"> & { usage: Pick<Usage, "app" | "state">[] })[];
};

export function compareData(ds: Dataset): CompareData {
  const byId = new Map(ds.endpoints.map((e) => [e.id, e]));
  return {
    apps: ds.apps
      .map(({ slug, name }) => ({ slug, name, endpoints: compare(ds, [slug]).length }))
      .sort((a, b) => a.name.localeCompare(b.name, "hu")),
    endpoints: buildIndex(ds).endpoints.map(({ id }) => {
      const { path, title, usage } = byId.get(id)!;
      return { id, path, title, usage: usage.map(({ app, state }) => ({ app, state })) };
    }),
  };
}

export type Choice = { apps: string[]; onlyDifferent: boolean };

/** What is compared before the reader chooses. */
const START = ["firka", "folio", "pala"];

/** The choice in an address, for example "?app=firka,pala&eltero=1". Names that stand for no app are ignored. */
export function readChoice(query: string, apps: Comparable["apps"]): Choice {
  const params = new URLSearchParams(query);
  return {
    apps: knownApps(params.get("app")?.split(",") ?? START, apps),
    onlyDifferent: params.get("eltero") === "1",
  };
}

/** An empty choice is written too, or else the page would start again with START. */
export const writeChoice = ({ apps, onlyDifferent }: Choice): string =>
  `?app=${apps.join(",")}${onlyDifferent ? "&eltero=1" : ""}`;
