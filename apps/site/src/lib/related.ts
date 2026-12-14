import type { Endpoint } from "@kreta-docs/schema";

const MOST = 8;

/** Blanks are equal however they are named, and so are spellings that differ only in case. */
const partsOf = (path: string): string[] => path.toLowerCase().replace(/\{[^}]*\}/g, "{}").split("/").filter(Boolean);

/** The nearest endpoint above this one in its path, then those below it, nearest first. */
export function oneStepAway(e: Endpoint, all: readonly Endpoint[]): Endpoint[] {
  const own = partsOf(e.path);
  const others = all
    .filter((other) => other.id !== e.id && other.group === e.group && other.host === e.host)
    .map((endpoint) => ({ endpoint, parts: partsOf(endpoint.path) }));
  const startsWith = (long: string[], short: string[]) =>
    long.length > short.length && short.every((part, i) => part === long[i]);

  const above = others.filter(({ parts }) => startsWith(own, parts)).sort((a, b) => b.parts.length - a.parts.length);
  const below = others.filter(({ parts }) => startsWith(parts, own))
    .sort((a, b) => a.parts.length - b.parts.length || a.endpoint.path.localeCompare(b.endpoint.path, "hu"));
  return [...above.slice(0, 1), ...below].slice(0, MOST).map(({ endpoint }) => endpoint);
}
