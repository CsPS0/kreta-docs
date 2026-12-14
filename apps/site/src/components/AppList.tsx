"use client";

import Link from "next/link";
import { useRef, useSyncExternalStore } from "react";
import { currentQuery, replaceQuery, subscribeToQuery } from "@/lib/address-bar";
import { articleOf } from "@/lib/article";
import { countText, filterApps, kindsOf, OWN_APP, readAppFilters, statusesOf, writeAppFilters, type AppEntry, type AppFilters } from "@/lib/apps";
import { licenseName } from "@/lib/license";
import { AddressWatch } from "./AddressWatch";
import { Choice, Field } from "./EndpointList";
import { Label, wordsOf } from "./Label";

/** All apps with their filters, which live in the address. The built page has none, so it holds every app. */
export function AppList({ apps }: { apps: readonly AppEntry[] }) {
  const filters = readAppFilters(useSyncExternalStore(subscribeToQuery, currentQuery, () => ""), apps);
  const shown = filterApps(apps, filters);
  const form = useRef<HTMLFormElement>(null);

  const change = (part: Partial<AppFilters>) => replaceQuery(writeAppFilters({ ...filters, ...part }));
  const clear = () => {
    replaceQuery("");
    form.current?.querySelector("select")?.focus();
  };

  return (
    <>
      <AddressWatch />
      <form
        ref={form}
        aria-label="Szűrés"
        onSubmit={(e) => e.preventDefault()}
        className="needs-script mt-6 grid max-w-[34rem] gap-x-4 sm:grid-cols-2"
      >
        <Field id="fajta" label="Fajta">
          <Choice id="fajta" value={filters.kind} onChange={(kind) => change({ kind })}>
            {kindsOf(apps).map((value) => <option key={value} value={value}>{wordsOf({ kind: "app-kind", value })}</option>)}
          </Choice>
        </Field>
        <Field id="allapot" label="Állapot">
          <Choice id="allapot" value={filters.status} onChange={(status) => change({ status })}>
            {statusesOf(apps).map((value) => <option key={value} value={value}>{wordsOf({ kind: "status", value })}</option>)}
          </Choice>
        </Field>
      </form>
      <p role="status" className="mt-6 text-soft">
        {shown.length === apps.length
          ? `Mind ${articleOf(apps.length)} ${apps.length} projekt`
          : `${shown.length} projekt ${articleOf(apps.length)} ${apps.length} közül`}
      </p>
      {shown.length > 0 ? (
        <ul className="mt-2 border-t border-line">{shown.map((app) => <AppRow key={app.slug} app={app} />)}</ul>
      ) : (
        <div className="mt-4 rounded-control bg-sheet p-6">
          <p>Nincs találat ezekkel a szűrőkkel.</p>
          <button
            type="button"
            onClick={clear}
            className="mt-4 min-h-touch rounded-control border-[1.5px] border-link px-4 font-bold text-link hover:bg-paper"
          >
            Szűrők törlése
          </button>
        </div>
      )}
    </>
  );
}

function AppRow({ app }: { app: AppEntry }) {
  return (
    <li className="grid gap-x-8 border-b border-line py-3 lg:grid-cols-[17rem_minmax(0,1fr)_8rem]">
      <div>
        <Link
          href={`/alkalmazasok/${app.slug}`}
          prefetch={false}
          className="inline-flex min-h-touch items-center font-bold lg:min-h-8"
        >
          {app.name}
        </Link>
        <p className="font-mono text-small text-soft">{app.repo}</p>
      </div>
      <div className="max-lg:mt-2 lg:pt-0.5">
        {app.summary !== undefined && <p className="max-w-[68ch]">{app.summary}</p>}
        {app.slug === OWN_APP && <p className="max-w-[68ch]">A Palát ennek az oldalnak a készítője írja.</p>}
        <p className="mt-1 text-small text-soft">
          <Label kind="app-kind" value={app.kind} />, licenc: {licenseName(app.license)}
        </p>
        <p className="mt-1 max-w-[76ch] text-small text-soft">
          <strong className="text-ink"><Label kind="status" value={app.status} /></strong>: {app.statusReason}
        </p>
      </div>
      <p className="tabular-nums max-lg:mt-2 lg:pt-0.5 lg:text-right">{countText(app)}</p>
    </li>
  );
}
