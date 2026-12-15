// Run after the site build: fails if the real-account module got into the site's output.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REAL_ACCOUNT_MARKER } from "./marker.ts";

const found: string[] = [];
for (const dir of process.argv.slice(2)) {
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
    const path = join(dir, file);
    try {
      if (readFileSync(path, "latin1").includes(REAL_ACCOUNT_MARKER)) found.push(path);
    } catch {
      // a folder
    }
  }
}
if (found.length > 0) {
  console.error(found.map((f) => `A valódi fiók modulja bekerült a webhely kimenetébe: ${f}`).join("\n"));
  process.exit(1);
}
