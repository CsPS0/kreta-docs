import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/** The data folder: next to the program in a download, else next to the source in the repository. */
export function dataDir(source = join(import.meta.dir, "..", "..", "..", "data"), program = process.execPath): string {
  // the program first: inside it the source's place is a real folder such as /data, which may hold something else
  for (const dir of [join(dirname(program), "data"), source]) if (existsSync(join(dir, "endpoints"))) return dir;
  throw new Error("Nem található a data mappa. A programmal egy mappában kell lennie.");
}
