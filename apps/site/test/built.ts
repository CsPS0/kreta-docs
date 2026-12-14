import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";

const OUT = join(import.meta.dir, "..", "out");

function requireBuild(): void {
  if (!existsSync(OUT)) throw new Error(`${OUT} is missing. Run "bun run build" first.`);
}

/** The HTML of a built page, for example builtPage("/") or builtPage("/vegpontok"). */
export function builtPage(route: string): string {
  requireBuild();
  const file = join(OUT, route === "/" ? "index.html" : `${route.slice(1)}.html`);
  if (!existsSync(file)) throw new Error(`No page was built for ${route} (looked for ${file}).`);
  return readFileSync(file, "utf8");
}

const filesEndingIn = (ending: string): string[] => {
  requireBuild();
  return readdirSync(OUT, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(ending));
};

/** Every built page, the 404 page included. */
export const builtRoutes = (): string[] =>
  filesEndingIn(".html").map((f) =>
    f === "index.html" ? "/" : `/${f.split(sep).join("/").slice(0, -".html".length)}`);

export const builtFiles = (ending: ".css" | ".js"): { file: string; text: string }[] =>
  filesEndingIn(ending).map((file) => ({ file, text: readFileSync(join(OUT, file), "utf8") }));

/** Whether an address such as "/vegpontok?x" or "/icon.svg" names a page or a file that was built. */
export function isBuilt(address: string): boolean {
  requireBuild();
  const path = address.replace(/[?#].*$/, "");
  const names = path === "/" ? ["index.html"] : [`${path}.html`, path];
  return names.some((name) => statSync(join(OUT, name), { throwIfNoEntry: false })?.isFile());
}
