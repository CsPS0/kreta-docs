"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { shownOf } from "@/lib/article";
import { NO_FILTERS, writeFilters } from "@/lib/filters";
import { GROUPS } from "@/lib/groups";
import { cleanQuery, groupOf, LONGEST_INPUT, pageOf, search, shareableQuery, type SearchEntry, type SearchIndex } from "@/lib/search";
import { AddressParts } from "./AddressParts";
import { AddressText } from "./AddressText";

type Props = { index: SearchIndex; example?: SearchEntry };

/**
 * The address field of the home page. Enter opens the list with the same question. The form sends only the
 * hidden field, so nothing private from pasted code gets into an address, also when Enter comes before React.
 */
export function AddressSearch({ index, example }: Props) {
  const [q, setQ] = useState("");
  return (
    <div className="mt-8">
      <form action="/vegpontok" className="needs-script mb-7">
        <input type="hidden" name="q" value={shareableQuery(index, q)} />
        <label htmlFor="cim" className="mb-2 block">Illessz be egy címet, vagy írj be egy szót</label>
        <input
          id="cim"
          type="search"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={LONGEST_INPUT}
          placeholder="https://klik123.e-kreta.hu/ellenorzo/v3/sajat/…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full rounded-control border-2 border-board-line bg-board-well px-4 py-3.5 font-mono text-[clamp(1rem,2vw,1.25rem)] text-chalk [color-scheme:dark] placeholder:text-chalk-soft"
        />
      </form>
      <Found index={index} example={example} q={useDeferredValue(q)} />
    </div>
  );
}

const MORE = 4;
const NOTHING = (
  <>
    Nincs találat. Hagyd el a cím végéről az azonosítót, vagy keress egy szóra, például: órarend. Lehet, hogy a cím
    a <Link href="/kimaradt" prefetch={false} className="font-bold text-chalk">kimaradtak között van</Link>.
  </>
);

/** The best hit taken apart and the next few below it, or the example while there is no question. */
export function Found({ index, example, q }: Props & { q: string }) {
  const asked = cleanQuery(q) !== "";
  const ids = asked ? search(index, q) : [];
  const [best = example, ...more] = ids.slice(0, MORE + 1).map((id) => index.endpoints.find((e) => e.id === id)!);
  const nothing = asked && ids.length === 0;
  const headline = nothing ? NOTHING
    : asked ? `${ids.length} találat${ids.length > 1 ? ", a legjobb" : ""}:`
    : best && "Így áll össze egy cím:";
  // Empty also when nothing of the question may stand in an address, as with a school's host: then the link is the whole list.
  const all = ids.length > 1 ? writeFilters(index, { ...NO_FILTERS, q }) : "";

  return (
    <div className="min-h-36">
      <p role="status" className="mb-7">{headline}</p>
      {best && !nothing && (
        <>
          <AddressParts host={best.host ?? "school"} path={best.path} group={groupOf(best)} title={best.title} />
          <p className="mt-3">
            <Link href={pageOf(best)} prefetch={false} className={BOARD_LINK}>Végpont megnyitása</Link>
          </p>
        </>
      )}
      {more.length > 0 && (
        <ul className="mt-4">
          {more.map((entry) => (
            <li key={entry.id}>
              <Link
                href={pageOf(entry)}
                prefetch={false}
                className="group flex min-h-touch items-center justify-between gap-4 border-t border-board-line py-2 text-chalk no-underline max-sm:flex-col max-sm:items-start max-sm:gap-0"
              >
                <span className="font-mono group-hover:underline"><AddressText address={entry.path} /></span>
                <span className="flex-none text-small text-chalk-soft">{entry.title ?? GROUPS[groupOf(entry)].name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link
          href={`/vegpontok${all}`}
          prefetch={false}
          className={BOARD_LINK}
        >
          {all !== "" ? shownOf(ids.length, ids.length, "találat") : shownOf(index.endpoints.length, index.endpoints.length, "végpont")}
        </Link>
      </p>
    </div>
  );
}

const BOARD_LINK = "inline-flex min-h-touch items-center font-bold text-chalk";
