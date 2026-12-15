import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..", "..");
const json = (file: string) => JSON.parse(readFileSync(join(root, file), "utf8"));

test("Vercel serves the built static site and nothing else", () => {
  const bun = readFileSync(join(root, ".bun-version"), "utf8").trim();
  expect(json("vercel.json")).toEqual({
    $schema: "https://openapi.vercel.sh/vercel.json",
    framework: null,
    installCommand: `bunx bun@${bun} install --frozen-lockfile`,
    buildCommand: "bun run build",
    outputDirectory: "apps/site/out",
    // the export writes sajat-fiok.html; without this, /sajat-fiok is a 404 on a direct load
    cleanUrls: true,
  });
});

test("the site build still ends with the guard that keeps the real-account tool out", () =>
  expect(json("apps/site/package.json").scripts.build).toEndWith("bun ../../packages/real/src/guard-site.ts out .next"));
