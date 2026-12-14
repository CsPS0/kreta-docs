import type { Endpoint } from "@kreta-docs/schema";
import { shownHost } from "./address";
import { GROUPS } from "./groups";

/** The title, or else the last part of the path that is no blank. */
export const headingOf = ({ title, path }: Endpoint): string =>
  title ?? path.split("/").findLast((part) => part !== "" && !part.includes("{")) ?? path;

export function endpointMetadata(e: Endpoint): { title: string; description: string } {
  const methods = e.operations.map((o) => o.method).filter((method) => method !== "unknown").join(", ");
  const about = e.summary
    ?? `${shownHost(e.host)}${e.path} (${GROUPS[e.group].name}): paraméterek, válasz, és hogy melyik alkalmazás használja.`;
  return {
    title: `${headingOf(e)} (${methods && `${methods} `}${e.path})`,
    description: about.replaceAll("`", "").replace(/\b[a-z]+:\/\//gi, ""),
  };
}
