import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DataError, LeftOutSchema, type Method } from "@kreta-docs/schema";
import { parse } from "yaml";
import { z } from "zod";
import { canonical, type Candidate } from "./canonical.ts";
import type { Hit } from "./extract.ts";
import type { Manual } from "./manual.ts";

// What the import and the change report share: how an address is keyed and which hits and addresses they skip.

/** The research's key for an address: host (or {school}) and path, lowercase. */
export const keyOf = (c: Pick<Candidate, "host" | "path">): string =>
  `${c.host === "school" ? "{school}" : c.host}${c.path}`.toLowerCase();

export const CorrectionSchema = z.strictObject({
  from: z.string(),
  to: z.array(z.string()).min(1),
  reason: z.string(),
});
export type Correction = z.infer<typeof CorrectionSchema>;

/** Research addresses that were misread: where each one went. Missing file means none. */
export function loadCorrections(dataDir: string): Correction[] {
  const file = join(dataDir, "corrections.yaml");
  if (!existsSync(file)) return [];
  const result = z.array(CorrectionSchema).safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) throw new DataError(result.error.issues.map((i) => `corrections.yaml: ${i.path.join(".")}: ${i.message}`));
  return result.data;
}

export type Located = {
  file: string; line: number; commented: boolean; doc: boolean; address: Candidate["address"]; path: string;
  /** Set for an address a person added (data/manual.yaml). */
  manual?: boolean; method?: Method;
};
export type Index = Map<string, Located[]>;

export type Skip = (file: string, line: number) => boolean;

/** Adds a hit to the index under its group and key, once per file and line, unless the skip rule names it. */
export function addHit(index: Index, repo: string, hit: Hit, skip: Skip) {
  if (skip(hit.file, hit.line)) return;
  const c = canonical(hit.raw, repo);
  if (!c) return;
  const id = `${c.group} ${keyOf(c)}`;
  const list = index.get(id) ?? [];
  if (list.some((x) => x.file === hit.file && x.line === hit.line)) return;
  list.push({ file: hit.file, line: hit.line, commented: hit.commented, doc: hit.doc, address: c.address, path: c.path });
  index.set(id, list);
}

/** The left-out paths (host and path, lowercase). */
export function readLeftOut(dataDir: string): Set<string> {
  const file = join(dataDir, "left-out.yaml");
  if (!existsSync(file)) return new Set();
  const result = z.array(LeftOutSchema).safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) throw new DataError(result.error.issues.map((i) => `left-out.yaml: ${i.path.join(".")}: ${i.message}`));
  return new Set(result.data.map((l) => l.path.toLowerCase()));
}

/** The hits to leave out: lines named in manual.yaml, whole mock files, and excluded files, per app. */
export function skipRules(manual: Manual, excludedOf: (slug: string) => Set<string>): (slug: string) => Skip {
  const ignored = new Set(manual.ignore.map((i) => `${i.app}\0${i.file}\0${i.line}`));
  const mocks = new Set(manual.ignoreFiles.map((f) => `${f.app}\0${f.file}`));
  return (slug) => (file, line) =>
    ignored.has(`${slug}\0${file}\0${line}`) || mocks.has(`${slug}\0${file}`) || excludedOf(slug).has(file.toLowerCase());
}
