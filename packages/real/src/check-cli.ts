import { writeFileSync } from "node:fs";
import { runCheck } from "./check.ts";
import { realIo } from "./cli.ts";

const code = await runCheck(process.argv.slice(2), { ...realIo(), writeFile: (name, text) => writeFileSync(name, text) });
process.exit(code);
