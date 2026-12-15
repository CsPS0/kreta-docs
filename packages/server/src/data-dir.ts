import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/** The data folder: next to the source in the repository, next to the program in a download. */
export function dataDir(source = join(import.meta.dir, "..", "..", "..", "data"), program = process.execPath): string {
  for (const dir of [source, join(dirname(program), "data")]) if (existsSync(join(dir, "endpoints"))) return dir;
  throw new Error("Nem található a data mappa. A programmal egy mappában kell lennie.");
}
