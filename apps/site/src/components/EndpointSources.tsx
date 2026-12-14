import type { Source } from "@kreta-docs/schema";
import { huDate } from "@/lib/dates";
import { DataText } from "./DataText";

/** Written descriptions, as opposed to code, that something on the site rests on. */
export function EndpointSources({ slugs, sources }: { slugs: readonly string[]; sources: readonly Source[] }) {
  return (
    <ul className="space-y-3">
      {slugs.map((slug) => {
        const source = sources.find((s) => s.slug === slug);
        if (!source) throw new Error(`There is no source "${slug}"`);
        return (
          <li key={slug}>
            <a href={source.url} rel="noreferrer" className="font-bold max-sm:inline-flex max-sm:min-h-touch max-sm:items-center">{source.name}</a>
            <span className="text-soft"> (olvasva: {huDate(source.readOn)})</span>
            <p className="max-w-[68ch]"><DataText text={source.covers} /></p>
          </li>
        );
      })}
    </ul>
  );
}
