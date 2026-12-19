import type { HistoryEvent } from "@kreta-docs/schema";
import { huDate } from "@/lib/dates";

type Props = {
  sources: HistoryEvent["sources"];
  /** The day the page already names as the one the sources were read on. Only other days are written here. */
  readDay?: string;
  className?: string;
};

/** Where something is known from, as links out. A title is the source's own, so it stands in quotes, inside the link so they wrap with it. */
export function SourceList({ sources, readDay, className = "" }: Props) {
  return (
    <div className={`text-small ${className}`}>
      <p className="text-soft">{sources.length > 1 ? "Források" : "Forrás"}</p>
      <ul className="lg:mt-1">
        {sources.map(({ title, url, readOn }) => (
          <li key={url}>
            <a href={url} rel="noreferrer" className="inline-flex min-h-touch items-center py-1 lg:min-h-0">{`„${title}”`}</a>
            {readOn !== readDay && <span className="block text-soft">olvasva: {huDate(readOn)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
