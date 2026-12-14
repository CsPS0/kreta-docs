"use client";

import { useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { currentQuery, replaceQuery, subscribeToQuery } from "@/lib/address-bar";
import { MOST_APPS, readChoice, TOO_MANY, writeChoice, type Choice, type CompareData } from "@/lib/compare";
import { AddressWatch } from "./AddressWatch";
import { CompareLegend, CompareTable } from "./CompareTable";

/** The comparison with the choice of apps, which lives in the address. The built page has the first choice. */
export function Comparison({ data }: { data: CompareData }) {
  const query = useSyncExternalStore(subscribeToQuery, currentQuery, () => "");
  const choice = useMemo(() => readChoice(query, data.apps), [query, data]);
  const [next, setNext] = useState("");
  const [refused, setRefused] = useState(false);
  const field = useRef<HTMLSelectElement>(null);

  const change = (part: Partial<Choice>) => {
    setRefused(false);
    replaceQuery(writeChoice({ ...choice, ...part }));
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (choice.apps.length >= MOST_APPS) return setRefused(true);
    change({ apps: [...choice.apps, next] });
    setNext("");
  };
  const remove = (slug: string) => {
    change({ apps: choice.apps.filter((app) => app !== slug) });
    field.current?.focus();
  };

  const offered = data.apps.filter(({ slug, endpoints }) => endpoints > 0 && !choice.apps.includes(slug));
  return (
    <>
      <AddressWatch />
      <div className="needs-script mt-5">
        <ul aria-label="Kiválasztott alkalmazások" className="flex flex-wrap gap-2">
          {choice.apps.map((slug) => (
            <li key={slug}>
              <button
                type="button"
                onClick={() => remove(slug)}
                className="inline-flex min-h-touch items-center gap-2.5 rounded-control border-[1.5px] border-soft px-3 text-left hover:bg-sheet"
              >
                {data.apps.find((app) => app.slug === slug)!.name}
                <span aria-hidden="true" className="font-mono">×</span>
                <span className="sr-only">kivétele</span>
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="mt-4 flex max-w-[34rem] flex-wrap items-end gap-3">
          <div className="min-w-[12rem] grow">
            <label htmlFor="uj-app" className="mb-1.5 block font-bold">Alkalmazás hozzáadása</label>
            <select
              ref={field}
              id="uj-app"
              required
              value={next}
              onChange={(e) => setNext(e.target.value)}
              className="min-h-touch w-full rounded-control border-[1.5px] border-soft bg-paper px-3"
            >
              <option value="">Válassz</option>
              {offered.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </div>
          <button type="submit" className="min-h-touch rounded-control border-[1.5px] border-link px-4 font-bold text-link hover:bg-sheet">
            Hozzáadás
          </button>
        </form>
        <p role="alert" className={refused ? "mt-3 font-bold" : ""}>{refused && `${TOO_MANY}.`}</p>
        <label htmlFor="eltero" className="mt-3 inline-flex min-h-touch cursor-pointer items-center gap-2.5">
          <input
            id="eltero"
            type="checkbox"
            checked={choice.onlyDifferent}
            onChange={(e) => change({ onlyDifferent: e.target.checked })}
            className="size-[1.1rem] flex-none accent-link"
          />
          Csak azok a sorok, ahol eltérnek
        </label>
      </div>
      <div className="mb-6 mt-4"><CompareLegend /></div>
      <CompareTable data={data} {...choice} />
    </>
  );
}
