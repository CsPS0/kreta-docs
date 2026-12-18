"use client";

import { memo, useCallback, useDeferredValue, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { currentQuery, replaceQuery, subscribeToQuery } from "@/lib/address-bar";
import { shownOf } from "@/lib/article";
import { applyFilters, choicesOf, keepFilters, readFilters, writeFilters, type Choices, type Filters } from "@/lib/filters";
import { GROUPS, GROUP_ORDER, PRACTICE_GROUPS } from "@/lib/groups";
import { groupOf, LONGEST_INPUT, type SearchEntry, type SearchIndex } from "@/lib/search";
import { AddressWatch } from "./AddressWatch";
import { EndpointRow } from "./EndpointRow";
import { wordsOf } from "./Label";

/**
 * All endpoints with search and filters. The filters live in the address. The built page has none, so it
 * holds the whole list, which is also what stays where scripts do not run.
 */
export function EndpointList({ index }: { index: SearchIndex }) {
  const choices = useMemo(() => choicesOf(index), [index]);
  const query = useSyncExternalStore(subscribeToQuery, currentQuery, () => "");
  const filters = readFilters(query, choices);
  // Typing stays quick: the rows may follow a moment later.
  const shownQuery = useDeferredValue(query);
  const { shown, endpoints, counts } = useMemo(() => {
    const shown = readFilters(shownQuery, choices);
    return { shown, ...applyFilters(index, shown) };
  }, [index, choices, shownQuery]);
  const searchField = useRef<HTMLInputElement>(null);

  const change = (part: Partial<Filters>) => {
    const next = { ...filters, ...part };
    replaceQuery(keepFilters(next), writeFilters(index, next));
  };
  const clear = useCallback(() => {
    replaceQuery("", "");
    searchField.current?.focus();
  }, []);

  const total = index.endpoints.length;
  return (
    <div className="wrap grid grid-cols-[minmax(0,1fr)] pb-16 pt-8 lg:grid-cols-[auto_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start">
      <AddressWatch />
      <h1 className="text-h1 lg:col-start-2">Végpontok</h1>
      <form
        aria-label="Szűrés"
        onSubmit={(e) => e.preventDefault()}
        className="needs-script my-5 grid grid-cols-2 gap-x-4 gap-y-5 lg:sticky lg:top-[calc(var(--header)+1rem)] lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:-m-1.5 lg:mr-[2.125rem] lg:max-h-[calc(100vh-var(--header)-2rem)] lg:w-[16.75rem] lg:grid-cols-1 lg:overflow-auto lg:p-1.5"
      >
        <Field id="kereses" label="Keresés" wide>
          <input
            ref={searchField}
            id="kereses"
            type="search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={LONGEST_INPUT}
            value={filters.q}
            onChange={(e) => change({ q: e.target.value })}
            onBlur={() => change({})}
            className={`${CONTROL} font-mono`}
          />
        </Field>
        <Field id="app" label="Alkalmazás" wide>
          <Choice id="app" value={filters.app} onChange={(app) => change({ app })}>
            {choices.apps.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
          </Choice>
        </Field>
        <Field id="forras" label="Megbízhatóság">
          <Choice id="forras" value={filters.confidence} onChange={(confidence) => change({ confidence })}>
            {choices.confidences.map((value) => <option key={value} value={value}>{wordsOf({ kind: "confidence", value })}</option>)}
          </Choice>
        </Field>
        <Field id="hatas" label="Hatás">
          <Choice id="hatas" value={filters.effect} onChange={(effect) => change({ effect })}>
            {choices.effects.map((value) => <option key={value} value={value}>{wordsOf({ kind: "effect", value })}</option>)}
          </Choice>
        </Field>
        <GroupFilter groups={choices.groups} counts={counts} chosen={filters.groups} onChange={(groups) => change({ groups })} />
      </form>
      <div className="lg:col-start-2">
        <div role="status">
          <p className="mt-1 text-soft">
            {shownOf(endpoints.length, total, "végpont")}
          </p>
          {endpoints.length === 0 && <p className="mt-8 rounded-t-control bg-sheet px-6 pt-6">Nincs találat ezekkel a szűrőkkel.</p>}
        </div>
        <Results endpoints={endpoints} q={shown.q} onClear={clear} />
        <p className="mt-8">
          A végpontok <a href="/openapi.json">OpenAPI-fájlként</a> is letölthetők.
        </p>
      </div>
    </div>
  );
}

const CONTROL = "min-h-touch w-full rounded-control border-[1.5px] border-soft bg-paper px-3";

export function Field({ id, label, wide = false, children }: { id: string; label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "col-span-full" : ""}>
      <label htmlFor={id} className="mb-1.5 block font-bold">{label}</label>
      {children}
    </div>
  );
}

export function Choice<T extends string>({ id, value, onChange, children }: {
  id: string; value: T | ""; onChange: (value: T | "") => void; children: ReactNode;
}) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as T | "")} className={CONTROL}>
      <option value="">Mindegyik</option>
      {children}
    </select>
  );
}

/** Folded on phones, where it would push the list far down, unless it is in use. */
function GroupFilter({ groups, counts, chosen, onChange }: {
  groups: Choices["groups"]; counts: ReadonlyMap<string, number>; chosen: Filters["groups"]; onChange: (groups: Filters["groups"]) => void;
}) {
  const [opened, setOpened] = useState<boolean>();
  const open = opened ?? chosen.length > 0;
  return (
    <fieldset className="col-span-full">
      <legend className="mb-1.5 font-bold max-lg:hidden">Csoport</legend>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="csoportok"
        onClick={() => setOpened(!open)}
        className="flex min-h-touch w-full items-center gap-2 text-left font-bold lg:hidden"
      >
        <span aria-hidden="true" className="w-[1ch] font-mono">{open ? "\u2212" : "+"}</span>
        Csoport{chosen.length > 0 && ` (${chosen.length})`}
      </button>
      <div id="csoportok" className={open ? "" : "max-lg:hidden"}>
        {groups.map((group) => (
          <label key={group} className="flex min-h-touch cursor-pointer items-center gap-2.5 lg:min-h-8">
            <input
              type="checkbox"
              checked={chosen.includes(group)}
              onChange={(e) => onChange(e.target.checked ? [...chosen, group] : chosen.filter((g) => g !== group))}
              className="size-[1.1rem] flex-none accent-link"
            />
            {GROUPS[group].name}
            <span className="ml-auto tabular-nums text-soft">{counts.get(group) ?? 0}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The rows under their groups, in a group in the order they come in. Without any, the lower half of the message. */
export const Results = memo(function Results({ endpoints, q, onClear }: {
  endpoints: readonly SearchEntry[]; q: string; onClear: () => void;
}) {
  if (endpoints.length === 0) {
    return (
      <div className="rounded-b-control bg-sheet px-6 pb-6 pt-4">
        <button
          type="button"
          onClick={onClear}
          className="min-h-touch rounded-control border-[1.5px] border-link px-4 font-bold text-link hover:bg-paper"
        >
          Szűrők törlése
        </button>
      </div>
    );
  }
  return GROUP_ORDER.map((group) => {
    const rows = endpoints.filter((entry) => groupOf(entry) === group);
    if (rows.length === 0) return null;
    return (
      <section key={group} className="mt-8">
        <header className="rounded-control bg-sheet px-4 py-3">
          <h2 className="text-h3">{GROUPS[group].name}</h2>
          <p className="text-soft">{GROUPS[group].about}</p>
          {!PRACTICE_GROUPS.has(group) && <p className="text-small text-soft">Ebben a csoportban a gyakorlószerver nem válaszol.</p>}
        </header>
        <ul>{rows.map((entry) => <EndpointRow key={entry.id} entry={entry} q={q} />)}</ul>
      </section>
    );
  });
});
