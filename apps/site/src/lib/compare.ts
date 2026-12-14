import type { App, Dataset, Endpoint, Method, Operation, Usage } from "@kreta-docs/schema";
import { countsOf, type Counts } from "./apps";
import { buildIndex } from "./search";

type State = Usage["state"];

/** What a comparison reads. The whole data fits, and so does the small part of it that travels to the browser. */
type Comparable = {
  apps: readonly Pick<App, "slug">[];
  endpoints: readonly (Pick<Endpoint, "id"> & {
    operations: readonly Pick<Operation, "method">[];
    usage: readonly Pick<Usage, "app" | "method" | "state">[];
  })[];
};

/** One way an app uses an endpoint. The method is there only if the endpoint has more than one. */
export type Use = { method?: Method; state: State };
/** A cell for each app; an empty one where the app does not have the endpoint. */
export type CompareRow = { endpoint: string; cells: Use[][] };

export const MOST_APPS = 6;
export const TOO_MANY = `Legfeljebb ${MOST_APPS} alkalmazás hasonlítható össze`;

const METHODS: Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "unknown"];

/** For an app that uses a method in several ways: what could be a call counts before what is known to be none. */
const STRONGEST_FIRST: State[] = ["called", "unchecked", "defined-only", "docs-only"];

/** The names that stand for an app, each once, in the order they were chosen. */
const knownApps = (slugs: readonly string[], apps: Comparable["apps"]): string[] =>
  [...new Set(slugs)].filter((slug) => apps.some((app) => app.slug === slug));

/** In one fixed order, so that equal uses make equal cells. */
export const inUseOrder = (a: Pick<Usage, "method" | "state">, b: Pick<Usage, "method" | "state">): number =>
  METHODS.indexOf(a.method) - METHODS.indexOf(b.method) || STRONGEST_FIRST.indexOf(a.state) - STRONGEST_FIRST.indexOf(b.state);

function cellOf(usages: Comparable["endpoints"][number]["usage"], namesMethods: boolean): Use[] {
  if (namesMethods) {
    const sorted = usages.toSorted(inUseOrder);
    return sorted.filter((u, i) => u.method !== sorted[i - 1]?.method).map(({ method, state }) => ({ method, state }));
  }
  const state = STRONGEST_FIRST.find((s) => usages.some((u) => u.state === s));
  return state === undefined ? [] : [{ state }];
}

/** One row for each endpoint that at least one of the apps has. */
export function compare(ds: Comparable, apps: readonly string[]): CompareRow[] {
  const chosen = knownApps(apps, ds.apps);
  if (chosen.length > MOST_APPS) throw new Error(TOO_MANY);
  return ds.endpoints
    .map(({ id, operations, usage }) => {
      const methods = new Set([...operations, ...usage].map((x) => x.method).filter((method) => method !== "unknown"));
      return {
        endpoint: id,
        cells: chosen.map((slug) => cellOf(usage.filter((u) => u.app === slug), methods.size > 1)),
      };
    })
    .filter(({ cells }) => cells.some((uses) => uses.length > 0));
}

/** Whether the same stands in every cell. */
export const agree = ({ cells }: CompareRow): boolean => new Set(cells.map((uses) => JSON.stringify(uses))).size < 2;

export type CompareData = {
  /** By name. */
  apps: (Pick<App, "slug" | "name" | "repo"> & Counts)[];
  /** In the order of the endpoint list. */
  endpoints: (Pick<Endpoint, "id" | "path" | "title"> & Comparable["endpoints"][number])[];
};

export function compareData(ds: Dataset): CompareData {
  const byId = new Map(ds.endpoints.map((e) => [e.id, e]));
  return {
    apps: ds.apps
      .map(({ slug, name, repo }) => ({ slug, name, repo, ...countsOf(ds.endpoints, slug) }))
      .sort((a, b) => a.name.localeCompare(b.name, "hu")),
    endpoints: buildIndex(ds).endpoints.map(({ id }) => {
      const { path, title, operations, usage } = byId.get(id)!;
      return {
        id, path, title,
        operations: operations.map(({ method }) => ({ method })),
        usage: usage.map(({ app, method, state }) => ({ app, method, state })),
      };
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
