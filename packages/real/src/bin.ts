import { runPractice } from "../../server/src/cli.ts";
import { runCheckCli } from "./check-cli.ts";
import { realIo } from "./cli.ts";
import { runReal } from "./run.ts";

const USAGE = `Használat: kreta-docs <gyakorlo|valodi|ellenorzes> [kapcsolók]
  gyakorlo     helyi gyakorlószerver kitalált adatokkal [--port <szám>]
  valodi       a saját Kréta-fiókod ezen a gépen [--port <szám>] [--bovitmeny <azonosító>]
  ellenorzes   a valódi válaszok összevetése a leírással [--egy-forras] [--vegpont <azonosító>]
  --verzio     a program verziója`;

// the release build writes the version in here (release.ts, --define); run from source it is unset
const VERSION = process.env.KRETA_DOCS_VERSION ?? "fejlesztői változat";

const [command, ...rest] = process.argv.slice(2);
if (command === "gyakorlo") runPractice(rest);
else if (command === "valodi") process.exitCode = await runReal(rest, realIo());
else if (command === "ellenorzes") process.exit(await runCheckCli(rest));
else if (command === "--verzio" || command === "--version") console.log(`kreta-docs ${VERSION}`);
else {
  console.error(USAGE);
  process.exit(1);
}
