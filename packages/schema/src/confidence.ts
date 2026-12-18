import type { Dataset, Endpoint } from "./types.ts";

export type Confidence = "verified" | "multiple" | "single" | "old";

/** Worked out from the data, never stored, so it cannot drift from the sources. */
export function confidenceOf(e: Endpoint, ds: Dataset): Confidence {
  if (e.verified) return "verified";
  // An address of the old API stands only if a project known to work today calls it.
  if (e.group === "legacy" && !e.usage.some((u) => u.state === "called" && ds.apps.find((a) => a.slug === u.app)?.status === "working"))
    return "old";

  const counted: { family: string; old: boolean }[] = [];
  for (const u of e.usage) {
    const app = ds.apps.find((a) => a.slug === u.app);
    if (app) counted.push({ family: app.family, old: app.status === "retired" });
  }
  for (const slug of e.sources) {
    const source = ds.sources.find((s) => s.slug === slug);
    if (source) counted.push({ family: source.family, old: source.era === "v1" });
  }

  if (counted.length === 0) return "single";
  if (counted.every((c) => c.old)) return "old";
  return new Set(counted.map((c) => c.family)).size >= 2 ? "multiple" : "single";
}
