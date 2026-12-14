import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DataError, GroupSchema, MethodSchema, excludedKey, FilePathSchema, readExcludedSources, readManualFiles, SlugSchema } from "@kreta-docs/schema";
import { parse } from "yaml";
import { z } from "zod";

/** An address a person followed by hand: the extractor cannot find it because the code joins it to a base. */
export const AddSchema = z.strictObject({
  app: SlugSchema,
  group: GroupSchema,
  host: z.string(), // "school" or a host name
  path: z.string().startsWith("/"),
  method: MethodSchema,
  file: FilePathSchema,
  line: z.number().int().positive(),
  baseFile: FilePathSchema.optional(),
  baseLine: z.number().int().positive().optional(),
  commented: z.boolean().optional(),
  /** A Hungarian sentence for the endpoint's quirks. */
  quirk: z.string().optional(),
  /** Why the search for the path's words is skipped: the address is not written in the files that the search reads. */
  wordsNotChecked: z.string().min(10).optional(),
});

/** A line the extractor finds that is no request: a comment, a check on an address, a Referer value. */
export const IgnoreSchema = z.strictObject({
  app: SlugSchema,
  file: FilePathSchema,
  line: z.number().int().positive(),
  reason: z.string(),
});

/** A whole file of an app that the general rules would read wrongly; the list it stands in says how. */
export const FileRuleSchema = z.strictObject({
  app: SlugSchema,
  file: FilePathSchema,
  reason: z.string(),
});

export const ManualSchema = z.strictObject({
  add: z.array(AddSchema).default([]),
  ignore: z.array(IgnoreSchema).default([]),
  /** Mock or fake servers: no evidence that the app requests anything. */
  ignoreFiles: z.array(FileRuleSchema).default([]),
  /** Files that only describe addresses: their lines count as documentation, like a .md file. */
  docFiles: z.array(FileRuleSchema).default([]),
  /** Files named like a test that are part of the app: read like any other source file. */
  appFiles: z.array(FileRuleSchema).default([]),
});

export type Add = z.infer<typeof AddSchema>;
export type Ignore = z.infer<typeof IgnoreSchema>;
export type FileRule = z.infer<typeof FileRuleSchema>;
export type Manual = z.infer<typeof ManualSchema>;

/** data/manual.yaml; a missing file means nothing. The loader of the dataset ignores it. */
export function loadManual(dataDir: string): Manual {
  const file = join(dataDir, "manual.yaml");
  if (!existsSync(file)) return { add: [], ignore: [], ignoreFiles: [], docFiles: [], appFiles: [] };
  const result = ManualSchema.safeParse(parse(readFileSync(file, "utf8")) ?? {});
  if (!result.success) throw new DataError(result.error.issues.map((i) => `manual.yaml: ${i.path.join(".")}: ${i.message}`));
  refuseExcluded(dataDir);
  return result.data;
}

/** An entry of any kind that names an excluded file, also as a base file, is an error: such a file is never read. */
function refuseExcluded(dataDir: string) {
  const excluded = new Set(readExcludedSources(dataDir).map((x) => excludedKey(x.app, x.file)));
  const problems = readManualFiles(dataDir)
    .filter((m) => excluded.has(excludedKey(m.app, m.file)))
    .map((m) => `manual.yaml: ${m.where} (${m.app}): points to an excluded source`);
  if (problems.length) throw new DataError(problems);
}

/** The excluded files of one app, in lower case: see excludedKey. */
export const excludedFilesOf = (excluded: { app: string; file: string }[], app: string): Set<string> =>
  new Set(excluded.filter((x) => x.app === app).map((x) => x.file.toLowerCase()));

/** The files of one app that are read although they look like tests. */
export const appFilesOf = (manual: Manual, app: string): Set<string> =>
  new Set(manual.appFiles.filter((f) => f.app === app).map((f) => f.file));

const lower = (s: string) => s.toLowerCase();

/**
 * Checks one added address against the checkout: the file and the line exist, and the line (with the base line)
 * holds the path's fixed parts. Parts the code only fills in with a fixed word for a variable may stand anywhere
 * in the app's code. An entry with wordsNotChecked skips the word search (the file and a non-empty line are still
 * needed), and is an error when the words would be found anyway. Returns a message, or null when the entry holds.
 */
export function checkAdd(
  add: Add,
  read: (file: string) => string[] | null,
  appHas: (word: string) => boolean,
): string | null {
  const lines = read(add.file);
  if (!lines) return `${add.file} does not exist in ${add.app}`;
  if (add.line > lines.length) return `${add.file}:${add.line} is past the end of the file (${lines.length} lines)`;
  if (add.wordsNotChecked !== undefined) {
    if (lines[add.line - 1]!.trim() === "") return `${add.file}:${add.line} is an empty line`;
    return wordsMessage(add, read, appHas) === null ? `${add.file}:${add.line}: wordsNotChecked is not needed, the path words are found` : null;
  }
  return wordsMessage(add, read, appHas);
}

function wordsMessage(add: Add, read: (file: string) => string[] | null, appHas: (word: string) => boolean): string | null {
  const lines = read(add.file)!;
  let text = lines[add.line - 1]!;
  if (add.baseFile !== undefined && add.baseLine !== undefined) {
    const base = read(add.baseFile);
    if (!base) return `${add.baseFile} does not exist in ${add.app}`;
    if (add.baseLine > base.length) return `${add.baseFile}:${add.baseLine} is past the end of the file`;
    text += "\n" + base[add.baseLine - 1]!;
  }
  text = lower(text);
  const words = add.path.split("/").filter((w) => w !== "" && w !== "{}").map((w) => lower(w.replace(/\?.*$/, "")));
  if (words.length === 0) return `${add.path} has no fixed part`;
  const lastOn = words.map((w) => text.includes(w)).lastIndexOf(true);
  if (lastOn < 0) return `${add.file}:${add.line} holds no part of ${add.path}`;
  // the words after the last one on the line were put in for a variable: the app must use them somewhere
  for (const w of words.slice(lastOn + 1)) if (!appHas(w)) return `${add.app} never uses the word "${w}" of ${add.path}`;
  return null;
}
