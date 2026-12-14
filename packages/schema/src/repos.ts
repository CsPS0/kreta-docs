import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import type { Problem } from "./check.ts";
import { DataError } from "./load.ts";
import type { Dataset } from "./types.ts";
import { HttpsUrlSchema, SlugSchema } from "./values.ts";

export const RepoEntrySchema = z.strictObject({
  slug: SlugSchema,
  repo: z.string().regex(/^[^/\s]+\/[^/\s]+$/, "owner/name"),
  url: HttpsUrlSchema,
  commit: z.string().regex(/^[0-9a-f]{40}$/, "a full 40 character commit hash"),
  source: z.string().optional(),
});
export type RepoEntry = z.infer<typeof RepoEntrySchema>;

/** Reads and checks data/repos.yaml: the repositories that the collector reads, with their pinned commits. */
export function loadRepos(dataDir: string): RepoEntry[] {
  const rel = "repos.yaml";
  let raw: unknown;
  try {
    raw = parse(readFileSync(join(dataDir, rel), "utf8"));
  } catch (e) {
    throw new DataError([`${rel}: (file): ${(e as Error).message.split("\n")[0]}`]);
  }
  const result = z.array(RepoEntrySchema).safeParse(raw);
  if (!result.success) {
    throw new DataError(result.error.issues.map((i) => `${rel}: ${i.path.join(".") || "(file)"}: ${i.message}`));
  }
  const seen = new Set<string>();
  const problems: string[] = [];
  result.data.forEach((entry, index) => {
    if (seen.has(entry.slug)) problems.push(`${rel}: ${index}.slug: "${entry.slug}" is used twice`);
    seen.add(entry.slug);
  });
  if (problems.length > 0) throw new DataError(problems);
  return result.data;
}

/** The repo, url and commit of every app must be those of data/repos.yaml. */
export function checkApps(ds: Dataset, repos: RepoEntry[]): Problem[] {
  const problems: Problem[] = [];
  const pinOf = new Map(repos.map((r) => [r.slug, r]));
  for (const a of ds.apps) {
    const file = `apps/${a.slug}.yaml`;
    const pin = pinOf.get(a.slug);
    if (!pin) {
      problems.push({ file, message: `"${a.slug}" is not in repos.yaml` });
      continue;
    }
    for (const key of ["repo", "url", "commit"] as const) {
      if (a[key] !== pin[key]) problems.push({ file, message: `${key} is "${a[key]}", repos.yaml has "${pin[key]}"` });
    }
  }
  return problems;
}
