import { existsSync, type Dirent, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import {
  AppSchema, EndpointSchema, ExcludedSourceSchema, FieldListSchema, type FieldList, LeftOutSchema, SourceSchema,
  type Dataset, type ExcludedSource, type ManualFile,
} from "./types.ts";

export class DataError extends Error {
  constructor(readonly problems: string[]) {
    super(`${problems.length} data problem(s):\n${problems.join("\n")}`);
    this.name = "DataError";
  }
}

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const listDir = (dir: string) =>
  existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).sort((a, b) => byCode(a.name, b.name)) : [];

function describe(rel: string, error: z.ZodError): string[] {
  return error.issues.map((i) => `${rel}: ${i.path.join(".") || "(file)"}: ${i.message}`);
}

const MANUAL_LISTS = ["add", "ignore", "ignoreFiles", "docFiles", "appFiles"] as const;

/**
 * The files that entries of data/manual.yaml name, read without the collector's schema (a broken entry is
 * the collector's problem, not ours). `add` entries also name a base file.
 */
export function readManualFiles(root: string): ManualFile[] {
  const file = join(root, "manual.yaml");
  if (!existsSync(file)) return [];
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, "utf8"));
  } catch {
    return [];
  }
  if (typeof raw !== "object" || raw === null) return [];
  const found: ManualFile[] = [];
  for (const list of MANUAL_LISTS) {
    const entries = (raw as Record<string, unknown>)[list];
    if (!Array.isArray(entries)) continue;
    entries.forEach((entry, i) => {
      if (typeof entry !== "object" || entry === null) return;
      const { app, file, baseFile } = entry as Record<string, unknown>;
      if (typeof app !== "string") return;
      for (const f of [file, baseFile])
        if (typeof f === "string") found.push({ app, file: f, where: `${list}[${i}]` });
    });
  }
  return found;
}

/** data/excluded-sources.yaml; a missing file means nothing, a broken one is a DataError. */
export function readExcludedSources(root: string): ExcludedSource[] {
  const file = join(root, "excluded-sources.yaml");
  if (!existsSync(file)) return [];
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new DataError([`excluded-sources.yaml: (file): ${(e as Error).message.split("\n")[0]}`]);
  }
  const result = z.array(ExcludedSourceSchema).safeParse(raw ?? []);
  if (!result.success) throw new DataError(describe("excluded-sources.yaml", result.error));
  const seen = new Set<string>();
  result.data.forEach((x, i) => {
    const key = `${x.app}\0${x.file}`;
    if (seen.has(key)) problems.push(`excluded-sources.yaml: ${i}: ${x.app} lists the same file twice`);
    seen.add(key);
  });
  if (problems.length) throw new DataError(problems);
  return result.data;
}

export function loadDataset(root: string): Dataset {
  const problems: string[] = [];

  function readYaml<T>(file: string, rel: string, schema: z.ZodType<T>): T | undefined {
    let raw: unknown;
    try {
      raw = parse(readFileSync(file, "utf8"));
    } catch (e) {
      problems.push(`${rel}: (file): ${(e as Error).message.split("\n")[0]}`);
      return undefined;
    }
    const result = schema.safeParse(raw);
    if (!result.success) {
      problems.push(...describe(rel, result.error));
      return undefined;
    }
    return result.data;
  }

  function readList<T>(name: string, schema: z.ZodType<T>): T[] {
    const file = join(root, name);
    return existsSync(file) ? (readYaml(file, name, z.array(schema)) ?? []) : [];
  }

  function isYamlFile(entry: Dirent, rel: string): boolean {
    if (entry.isFile() && entry.name.endsWith(".yaml")) return true;
    problems.push(`${rel}: (file): expected a .yaml data file`);
    return false;
  }

  const endpoints = [];
  for (const group of listDir(join(root, "endpoints"))) {
    if (!group.isDirectory()) {
      problems.push(`endpoints/${group.name}: (file): expected a group folder`);
      continue;
    }
    for (const f of listDir(join(root, "endpoints", group.name))) {
      const rel = `endpoints/${group.name}/${f.name}`;
      if (!isYamlFile(f, rel)) continue;
      const ep = readYaml(join(root, rel), rel, EndpointSchema);
      if (!ep) continue;
      const expected = `${group.name}/${f.name.slice(0, -".yaml".length)}`;
      if (ep.group !== group.name) {
        problems.push(`${rel}: group: expected "${group.name}" to match the file's folder, got "${ep.group}"`);
        continue;
      }
      if (ep.id !== expected) {
        problems.push(`${rel}: id: expected "${expected}" to match the file's folder and name, got "${ep.id}"`);
        continue;
      }
      endpoints.push(ep);
    }
  }

  const apps = [];
  for (const f of listDir(join(root, "apps"))) {
    const rel = `apps/${f.name}`;
    if (!isYamlFile(f, rel)) continue;
    const app = readYaml(join(root, rel), rel, AppSchema);
    if (!app) continue;
    const expected = f.name.slice(0, -".yaml".length);
    if (app.slug !== expected) {
      problems.push(`${rel}: slug: expected "${expected}" to match the file name, got "${app.slug}"`);
      continue;
    }
    apps.push(app);
  }

  const sources = readList("sources.yaml", SourceSchema).sort((a, b) => byCode(a.slug, b.slug));
  const fields: FieldList[] = [];
  const fieldFiles: Record<string, string> = {};
  for (const f of listDir(join(root, "fields"))) {
    const rel = `fields/${f.name}`;
    if (!isYamlFile(f, rel)) continue;
    for (const list of readYaml(join(root, rel), rel, z.array(FieldListSchema)) ?? []) {
      const other = fieldFiles[list.name];
      if (other !== undefined) {
        problems.push(`${rel}: ${list.name}: field list name is also used in ${other}`);
        continue;
      }
      fieldFiles[list.name] = rel;
      fields.push(list);
    }
  }
  fields.sort((a, b) => byCode(a.name, b.name));
  const leftOut = readList("left-out.yaml", LeftOutSchema).sort((a, b) => byCode(a.path, b.path));

  let excluded: ExcludedSource[] = [];
  try {
    excluded = readExcludedSources(root);
  } catch (e) {
    if (!(e instanceof DataError)) throw e;
    problems.push(...e.problems);
  }
  const manualFiles = readManualFiles(root);

  if (problems.length) throw new DataError(problems);

  endpoints.sort((a, b) => byCode(a.id, b.id));
  apps.sort((a, b) => byCode(a.slug, b.slug));
  return { endpoints, apps, sources, fields, fieldFiles, leftOut, excluded, manualFiles };
}
