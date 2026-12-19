import { writeFileSync } from "node:fs";
import { runCheck } from "./check.ts";
import { realIo } from "./cli.ts";

/** Runs the check against the real account and returns the exit code. */
export const runCheckCli = (argv: string[]) => runCheck(argv, { ...realIo(), writeFile: (name, text) => writeFileSync(name, text) });

if (import.meta.main) process.exit(await runCheckCli(process.argv.slice(2)));
