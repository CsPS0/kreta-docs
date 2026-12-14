"use client";

import { useSyncExternalStore } from "react";
import { currentQuery, replaceQuery, subscribeToQuery } from "@/lib/address-bar";
import { byYear, kindCounts, readKinds, writeKinds, type HistoryItem } from "@/lib/history";
import { AddressWatch } from "./AddressWatch";
import { HistoryEntry } from "./HistoryEntry";
import { HISTORY_TOPICS, Mark } from "./Label";

/** The timeline with its filter. The filter lives in the address; the built page has none and holds everything. */
export function HistoryList({ items, readDay }: { items: readonly HistoryItem[]; readDay?: string }) {
  const kinds = readKinds(useSyncExternalStore(subscribeToQuery, currentQuery, () => ""));
  const years = byYear(items, kinds);
  const shown = years.reduce((sum, year) => sum + year.items.length, 0);
  return (
    <>
      <AddressWatch />
      <form onSubmit={(e) => e.preventDefault()} className="needs-script mt-5">
        <fieldset className="flex flex-wrap gap-x-7">
          <legend className="font-bold">Szűrés téma szerint</legend>
          {kindCounts(items).map(([kind, count]) => (
            <label key={kind} className="flex min-h-touch cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={kinds.includes(kind)}
                onChange={(e) => replaceQuery(writeKinds(e.target.checked ? [...kinds, kind] : kinds.filter((k) => k !== kind)))}
                className="size-[1.1rem] flex-none accent-link"
              />
              <Mark kind="history" value={kind} />
              {HISTORY_TOPICS[kind]}
              <span className="tabular-nums text-soft">{count}</span>
            </label>
          ))}
        </fieldset>
      </form>
      <p role="status" className="mt-2 text-soft">
        {shown === items.length ? `Mind a ${shown} bejegyzés` : `${shown} bejegyzés a ${items.length} közül`}
      </p>
      <Timeline years={years} readDay={readDay} />
    </>
  );
}

const anchorOf = (year: string) => `ev-${year}`;

/** The entries under their years, and links to these years. */
export function Timeline({ years, readDay }: { years: ReturnType<typeof byYear>; readDay?: string }) {
  return (
    <>
      <nav aria-label="Évek" className="mt-2">
        <ul className="-mx-1.5 flex flex-wrap">
          {years.map(({ year }) => (
            <li key={year}>
              <a href={`#${anchorOf(year)}`} className="inline-flex min-h-touch min-w-touch items-center justify-center px-1.5 tabular-nums">
                {year}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <ol className="relative mt-6 before:absolute before:bottom-0 before:left-[11px] before:top-0 before:w-0.5 before:bg-line lg:before:left-[calc(12rem+11px)]">
        {years.map(({ year, items }) => (
          <li key={year}>
            <h2 id={anchorOf(year)} className="relative mb-6 scroll-mt-4 w-fit rounded-control bg-board px-3 py-1 tabular-nums text-chalk lg:ml-[12.75rem] lg:-translate-x-1/2">
              {year}
            </h2>
            <ol>{items.map((item) => <HistoryEntry key={item.date + item.title} item={item} readDay={readDay} />)}</ol>
          </li>
        ))}
      </ol>
    </>
  );
}
