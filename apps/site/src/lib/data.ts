import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { loadDataset, type Dataset } from "@kreta-docs/schema";

/** The folder KRETA_DOCS_DATA names, or else the repository's data/ folder, found from `cwd` upwards. */
export function dataRoot(env: Record<string, string | undefined>, cwd: string): string {
  if (env.KRETA_DOCS_DATA) return resolve(cwd, env.KRETA_DOCS_DATA);
  for (let dir = cwd; ; dir = dirname(dir)) {
    const data = join(dir, "data");
    if (existsSync(join(data, "endpoints"))) return data;
    if (dir === dirname(dir)) throw new Error(`No data/endpoints above ${cwd}. Set KRETA_DOCS_DATA to the data folder.`);
  }
}

let loaded: Dataset | undefined;

export function getData(): Dataset {
  loaded ??= loadDataset(dataRoot(process.env, process.cwd()));
  return loaded;
}
