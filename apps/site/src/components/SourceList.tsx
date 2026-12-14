import type { HistoryEvent } from "@kreta-docs/schema";
import { huDate } from "@/lib/dates";

/** Where something is known from, as links out, with the day they were read. */
export function SourceList({ sources, className = "" }: { sources: HistoryEvent["sources"]; className?: string }) {
  const read = [...new Set(sources.map((source) => source.readOn))].sort().map(huDate);
  return (
    <div className={`text-small ${className}`}>
      <p className="text-soft">{sources.length > 1 ? "Források" : "Forrás"}, olvasva: {read.join(", ")}</p>
      <ul className="lg:mt-1">
        {sources.map(({ title, url }) => (
          <li key={url}>
            <a href={url} rel="noreferrer" className="inline-flex min-h-touch items-center py-1 lg:min-h-0">{title}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}
