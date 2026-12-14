import type { Endpoint } from "@kreta-docs/schema";

/** Beginnings that many endpoints share. What follows one of them is the endpoint's own part. */
const SHARED_BASE =
  /^\/(ellenorzo\/v3(\/sajat)?|naplo\/v[23]|dktapi\/(mobil\/)?intezmenyek|integration-kretamobile-api\/v1|mapi\/api\/v1|idp\/api\/v1|api(\/v\d)?|configuration|connect|account)(?=\/)/i;

/** Splits a path into its shared beginning ("" when there is none) and the endpoint's own part. */
export function splitPath(path: string): { base: string; own: string } {
  const base = SHARED_BASE.exec(path)?.[0] ?? "";
  return { base, own: path.slice(base.length) };
}

/** The host as shown on the site. Every school has its own, so its name is a blank. */
export const shownHost = (host: string): string => (host === "school" ? "{iskola}.e-kreta.hu" : host);

export type Run = { text: string; blank: boolean };

/** The last part keeps every break out of a blank: no } may follow before another brace. */
const BREAKS = /(?:(?<=[/.])|(?<=[^\p{Lu}/.])(?=\p{Lu}))(?![^{}]*\})/u;

/**
 * Cuts an address into pieces. A line may end only between two pieces: after a slash, after a dot
 * or before a capital letter. {} and {name} are blanks for the reader to fill in, and are never cut.
 */
export function breakable(address: string): Run[][] {
  return address.split(BREAKS).map((piece) =>
    piece.split(/(\{[^}]*\})/).filter((text) => text !== "").map((text) => {
      const name = /^\{(.*)\}$/.exec(text)?.[1];
      return name === undefined ? { text, blank: false } : { text: name || "{}", blank: true };
    }));
}

/** The path with the names of its parameters in the blanks, in order. Where that is not certain the blanks stay empty. */
export function namedPath({ path, operations }: Pick<Endpoint, "path" | "operations">): string {
  const [first = [], ...others] = operations.map(({ params }) => params.filter((p) => p.in === "path").map((p) => p.name));
  const blanks = path.split("{}").length - 1;
  if (first.length !== blanks || others.some((names) => names.join("/") !== first.join("/"))) return path;
  let next = 0;
  return path.replaceAll("{}", () => `{${first[next++]}}`);
}
