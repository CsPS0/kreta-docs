import { existsSync } from "node:fs";
import { join } from "node:path";
import { checkPractice, loadPractice } from "../../server/src/practice.ts";
import { checkSituations, loadSituations } from "../../server/src/situations.ts";
import { checkCompleteByEndpoint, checkDataset, type Problem } from "./check.ts";
import { DataError, loadDataset } from "./load.ts";
import { checkApps, loadRepos } from "./repos.ts";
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
let summary = "";
try {
  const ds = loadDataset(args.data);
  let found: Problem[];
  if (args.complete) {
    const results = (args.group ? [args.group] : GroupSchema.options).flatMap((g) => checkCompleteByEndpoint(ds, g));
    found = results.flatMap((r) => r.problems);
    const done = results.filter((r) => r.problems.length === 0).length;
    summary = `Végpont: ${done} / ${results.length} kész.`;
  } else {
    found = [...checkDataset(ds), ...checkApps(ds, loadRepos(args.data))];
    const practiceDir = join(args.data, "practice");
    if (existsSync(practiceDir)) {
      const practiceProblems = checkPractice(loadPractice(practiceDir));
      found.push(...practiceProblems.map((message) => ({ file: "practice", message })));
      const situationsFile = join(practiceDir, "situations.yaml");
      if (existsSync(situationsFile)) {
        const sitProblems = checkSituations(loadSituations(situationsFile));
        found.push(...sitProblems.map((message) => ({ file: "practice", message })));
      }
    }
  }
  problems = found.map((p) => `${p.file}: ${p.message}`);
} catch (e) {
  if (!(e instanceof DataError)) throw e;
  problems = e.problems;
}

if (summary) console.log(summary);
if (problems.length) fail(problems);
console.log(args.complete ? "Kész: minden végpont teljes." : "Rendben: nincs hiba az adatokban.");
