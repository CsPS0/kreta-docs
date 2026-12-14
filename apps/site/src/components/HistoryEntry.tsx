import Link from "next/link";
import { Fragment } from "react";
import { huDate } from "@/lib/dates";
import type { HistoryItem } from "@/lib/history";
import { Mark, wordsOf } from "./Label";
import { SourceList } from "./SourceList";

/**
 * One entry of the timeline, as an <li>. Its mark stands on the line that HistoryList draws: the date is
 * above the text on a phone, and left of the line where there is room.
 */
export function HistoryEntry({ item, readDay }: { item: HistoryItem; readDay?: string }) {
  const { date, kind, title, text, note, apps, sources } = item;
  return (
    <li className="relative grid gap-x-6 pb-10 pl-9 lg:grid-cols-[11rem_minmax(0,2fr)_minmax(0,1fr)] lg:gap-x-14 lg:pl-0">
      <span className="absolute left-0 top-0 flex w-6 justify-center bg-paper py-1.5 lg:left-[12rem]">
        <Mark kind="history" value={kind} />
      </span>
      <div className="flex flex-wrap items-baseline gap-x-3 lg:flex-col lg:items-end lg:text-right">
        <time dateTime={date} className="whitespace-nowrap font-bold tabular-nums">{huDate(date)}</time>
        <span className="text-small text-soft">{wordsOf({ kind: "history", value: kind })}</span>
      </div>
      <div>
        <h3 className="mt-1 lg:mt-0">{title}</h3>
        <p className="mt-2 max-w-[65ch]">{text}</p>
        {note && (
          <p className="mt-3 max-w-[65ch] rounded-control bg-sheet px-4 py-3 text-small">
            <strong>Megjegyzés:</strong> {note}
          </p>
        )}
        {apps.length > 0 && (
          <p className="mt-2 text-small">
            {apps.length > 1 ? "Projektek" : "Projekt"}:{" "}
            {apps.map(({ slug, name }, i) => (
              <Fragment key={slug}>
                {i > 0 && ", "}
                <Link href={`/alkalmazasok/${slug}`} prefetch={false} className="inline-flex min-h-touch items-center lg:min-h-0">
                  {name}
                </Link>
              </Fragment>
            ))}
          </p>
        )}
      </div>
      <SourceList sources={sources} readDay={readDay} className="mt-2 lg:mt-0" />
    </li>
  );
}
