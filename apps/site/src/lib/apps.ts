import type { App, Dataset, Source } from "@kreta-docs/schema";

/** The app by the author of this site. Its readers are told so. */

/** How many endpoints an app has, how many of them it calls, and for how many that is not known yet. */
export type Counts = { endpoints: number; called: number; unchecked: number };

export function countsOf(endpoints: Dataset["endpoints"], slug: string): Counts {
  const used = endpoints
    .map((e) => e.usage.filter((u) => u.app === slug).map((u) => u.state))
    .filter((states) => states.length > 0);
  const rest = used.filter((states) => !states.includes("called"));
  return {
    endpoints: used.length,
    called: used.length - rest.length,
    unchecked: rest.filter((states) => states.includes("unchecked")).length,
  };
}

/** The bare number would read as if the app used them all, so the parts add up to it. A count never breaks away from its word. */
export function countText({ endpoints, called, unchecked }: Counts): string {
  if (endpoints === 0) return "0 végpont";
  const notCalled = endpoints - called - unchecked;
  return `${endpoints} végpont (hívja:\u00a0${called}${unchecked > 0 ? `, még nincs átnézve:\u00a0${unchecked}` : ""}${notCalled > 0 ? `, nem hívja:\u00a0${notCalled}` : ""})`;
}

/** What the app list knows about an app. */
export type AppEntry =
  Pick<App, "slug" | "name" | "repo" | "kind" | "status" | "statusReason" | "license" | "summary"> & Counts;

/** Every app, the one with the most endpoints first. */
export function appList(ds: Dataset): AppEntry[] {
  return ds.apps
    .map(({ slug, name, repo, kind, status, statusReason, license, summary }) => ({
      slug, name, repo, kind, status, statusReason, license, summary,
      ...countsOf(ds.endpoints, slug),
    }))
    .sort((a, b) => b.endpoints - a.endpoints || a.name.localeCompare(b.name, "hu"));
}

/** The other projects and documents of an app's family. Together they count as one source. */
export const relativesOf = (app: App, ds: Dataset): { apps: App[]; sources: Source[] } => ({
  apps: ds.apps.filter((a) => a.family === app.family && a.slug !== app.slug),
  sources: ds.sources.filter((s) => s.family === app.family),
});

type Kind = App["kind"];
type Status = App["status"];

const KINDS: Kind[] = ["app", "library", "tool", "docs"];
const STATUSES: Status[] = ["working", "unknown", "retired"];

/** The values that occur, in the order they are offered. */
export const kindsOf = (apps: readonly AppEntry[]): Kind[] => KINDS.filter((kind) => apps.some((a) => a.kind === kind));
export const statusesOf = (apps: readonly AppEntry[]): Status[] =>
  STATUSES.filter((status) => apps.some((a) => a.status === status));

/** What the app list is narrowed to. An empty value does not narrow. */
export type AppFilters = { kind: Kind | ""; status: Status | "" };

/** The filters in an address, for example "?fajta=library&allapot=working". Values that do not occur are ignored. */
export function readAppFilters(query: string, apps: readonly AppEntry[]): AppFilters {
  const params = new URLSearchParams(query);
  return {
    kind: kindsOf(apps).find((kind) => kind === params.get("fajta")) ?? "",
    status: statusesOf(apps).find((status) => status === params.get("allapot")) ?? "",
  };
}

export function writeAppFilters({ kind, status }: AppFilters): string {
  const params = new URLSearchParams({ ...(kind && { fajta: kind }), ...(status && { allapot: status }) });
  return params.size > 0 ? `?${params}` : "";
}

export const filterApps = (apps: readonly AppEntry[], { kind, status }: AppFilters): AppEntry[] =>
  apps.filter((a) => (kind === "" || a.kind === kind) && (status === "" || a.status === status));
