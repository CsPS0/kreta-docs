import { join } from "node:path";
import { checkComplete, checkDataset, type Problem } from "./check.ts";
import { DataError, loadDataset } from "./load.ts";
import { GroupSchema } from "./types.ts";

const USAGE = "Használat: bun run check [--data <mappa>] [--complete [--group <csoport>]]";

function fail(lines: string[]): never {
  console.error(lines.join("\n"));
  process.exit(1);
}

function parseArgs(argv: string[]) {
  let data = join(import.meta.dir, "..", "..", "..", "data");
  let group: string | undefined;
  let complete = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--complete") complete = true;
    else if (arg === "--group" || arg === "--data") {
      const value = argv[++i];
      if (value === undefined) fail([`Hiányzik az érték: ${arg}`, USAGE]);
      if (arg === "--group") group = value;
      else data = value;
    } else fail([`Ismeretlen kapcsoló: ${arg}`, USAGE]);
  }
  if (group !== undefined && !GroupSchema.safeParse(group).success)
    fail([`Ismeretlen csoport: ${group}`, `Csoportok: ${GroupSchema.options.join(", ")}`, USAGE]);
  if (group !== undefined && !complete) fail(["A --group csak a --complete kapcsolóval használható.", USAGE]);
  return { data, complete, group: group as (typeof GroupSchema.options)[number] | undefined };
}

const args = parseArgs(process.argv.slice(2));

let problems: string[];
try {
  const ds = loadDataset(args.data);
  const found: Problem[] = args.complete
    ? (args.group ? [args.group] : GroupSchema.options).flatMap((g) => checkComplete(ds, g))
    : checkDataset(ds);
  problems = found.map((p) => `${p.file}: ${p.message}`);
} catch (e) {
  if (!(e instanceof DataError)) throw e;
  problems = e.problems;
}

if (problems.length) fail(problems);
console.log(args.complete ? "Kész: minden végpont teljes." : "Rendben: nincs hiba az adatokban.");
