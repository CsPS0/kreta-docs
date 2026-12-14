import type { App, Dataset, Usage } from "@kreta-docs/schema";
import Link from "next/link";
import type { ReactNode } from "react";
import { countsOf, countText, OWN_APP, relativesOf } from "@/lib/apps";
import { inUseOrder } from "@/lib/compare";
import { huDate } from "@/lib/dates";
import { GROUPS, GROUP_ORDER } from "@/lib/groups";
import { historyOf, yearAnchor, yearOf } from "@/lib/history";
import { licenseName } from "@/lib/license";
import { repoLink } from "@/lib/repo-link";
import { buildIndex, groupOf, pageOf, type SearchEntry } from "@/lib/search";
import { EndpointName } from "./EndpointName";
import { Label, wordsOf } from "./Label";

type UsedEndpoint = { entry: SearchEntry; usages: Usage[] };

/** One app: what it is, how it signs in, what it is related to, and its endpoints. */
export function AppPage({ ds, app }: { ds: Dataset; app: App }) {
  const usagesOf = new Map(ds.endpoints.map((e) => [e.id, e.usage.filter((u) => u.app === app.slug)]));
  const used = buildIndex(ds).endpoints
    .map((entry) => ({ entry, usages: usagesOf.get(entry.id)! }))
    .filter(({ usages }) => usages.length > 0);

  return (
    <article className="wrap pb-16 pt-6">
      <p><Link href="/alkalmazasok" className="inline-flex min-h-touch items-center">Alkalmazások</Link></p>
      <h1 className="mt-1 text-h1">{app.name}</h1>
      {app.summary !== undefined && <p className="mt-3 max-w-[60ch] text-lead">{app.summary}</p>}
      {app.slug === OWN_APP && <p className="mt-3 max-w-[68ch]">A Palát ennek az oldalnak a készítője írja.</p>}

      <dl className="mt-6 border-t border-line">
        <Fact name="Fajta">{wordsOf({ kind: "app-kind", value: app.kind })}</Fact>
        <Fact name="Állapot">
          <strong>{wordsOf({ kind: "status", value: app.status })}</strong>: {app.statusReason}
        </Fact>
        <Fact name="Licenc">{licenseName(app.license)}</Fact>
        <Fact name="Olvasott változat">
          <a href={repoLink(app)} rel="noreferrer">
            {app.repo} (<span className="font-mono">{app.commit.slice(0, 7)}</span>)
          </a>
          , utolsó változtatása: {huDate(app.lastActive)}
        </Fact>
      </dl>

      {app.login !== undefined && (
        <section className="mt-10">
          <h2>Bejelentkezés</h2>
          <p className="mt-3 max-w-[68ch]">{app.login}</p>
        </section>
      )}

      <Relatives ds={ds} app={app} />
      <AppHistory ds={ds} app={app} />
      <UsedEndpoints app={app} count={countText(countsOf(ds.endpoints, app.slug))} used={used} />
    </article>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 border-b border-line py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="font-bold">{name}</dt>
      <dd className="max-w-[76ch]">{children}</dd>
    </div>
  );
}

const RELATIVE = "inline-flex min-h-touch items-center";

function Relatives({ ds, app }: { ds: Dataset; app: App }) {
  const { apps, sources } = relativesOf(app, ds);
  const alone = apps.length + sources.length === 0;
  return (
    <section className="mt-10">
      <h2>Rokon projektek</h2>
      <p className="mt-3 max-w-[68ch]">{app.familyReason}</p>
      <p className="mt-3 max-w-[68ch] text-soft">
        {alone
          ? "Önálló forrásnak számít, amikor azt nézzük, hány egymástól független helyen szerepel egy cím."
          : "A rokon projektek együtt egy forrásnak számítanak: ha egy címet csak ők ismernek, az nem több független megerősítés."}
      </p>
      {!alone && (
        <ul className="mt-2 flex flex-wrap gap-x-7">
          {apps.map(({ slug, name }) => (
            <li key={slug}>
              <Link href={`/alkalmazasok/${slug}`} prefetch={false} className={RELATIVE}>{name}</Link>
            </li>
          ))}
          {sources.map(({ slug, name, url }) => (
            <li key={slug}><a href={url} rel="noreferrer" className={RELATIVE}>{name} (leírás)</a></li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The entries of the history page that name the app. Each leads to its year there. */
function AppHistory({ ds, app }: { ds: Dataset; app: App }) {
  const items = historyOf(ds).filter((item) => item.apps.some(({ slug }) => slug === app.slug));
  if (items.length === 0) return null;
  return (
    <section className="mt-10">
      <h2>Történet</h2>
      <ul className="mt-2">
        {items.map(({ date, title }) => (
          <li key={date + title} className="grid items-baseline gap-x-6 border-b border-line py-1.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <time dateTime={date} className="tabular-nums text-soft">{huDate(date)}</time>
            <Link href={`/tortenet#${yearAnchor(yearOf(date))}`} prefetch={false} className="inline-flex min-h-touch items-center lg:min-h-0">
              {title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function UsedEndpoints({ app, count, used }: { app: App; count: string; used: UsedEndpoint[] }) {
  const usages = used.flatMap((u) => u.usages);
  return (
    <section className="mt-10">
      <h2>Végpontok</h2>
      {used.length === 0 ? (
        <p className="mt-3">Nem találtunk végpontot a kódjában. Az okát a fenti összefoglaló írja le.</p>
      ) : (
        <p className="mt-3">
          {count}.{" "}
          <Link href={`/alkalmazasok/osszehasonlitas?app=${app.slug}`} prefetch={false}>
            Összehasonlítás más alkalmazásokkal
          </Link>
        </p>
      )}
      {usages.some((u) => u.state === "unchecked") && (
        <p className="mt-2 max-w-[68ch] text-soft">
          Ahol az áll, hogy még nem néztük meg, ott a cím szerepel a kódban, de azt nem ellenőriztük, hogy a projekt
          tényleg hívja-e.
        </p>
      )}
      {usages.some((u) => u.method === "unknown") && (
        <p className="mt-2 max-w-[68ch] text-soft">
          A kérdőjel azt jelzi, hogy ennél a projektnél nem ismerjük a módszert.
        </p>
      )}
      {GROUP_ORDER.map((group) => {
        const rows = used.filter(({ entry }) => groupOf(entry) === group);
        return rows.length > 0 && (
          <section key={group} className="mt-8">
            <header className="flex flex-wrap justify-between gap-x-6 rounded-control bg-sheet px-4 py-3">
              <h3>{GROUPS[group].name}</h3>
              <p className="tabular-nums text-soft">{rows.length} végpont</p>
            </header>
            <ul>{rows.map((row) => <UsedRow key={row.entry.id} {...row} />)}</ul>
          </section>
        );
      })}
    </section>
  );
}

function UsedRow({ entry, usages }: UsedEndpoint) {
  const sorted = usages.toSorted(inUseOrder);
  const uses = sorted.filter((u, i) => u.method !== sorted[i - 1]?.method || u.state !== sorted[i - 1]?.state);
  return (
    <li>
      <Link
        href={pageOf(entry)}
        prefetch={false}
        className="group grid items-center gap-x-4 gap-y-1 border-b border-line px-1 py-2.5 text-inherit no-underline hover:bg-sheet sm:grid-cols-[minmax(0,1fr)_17rem] sm:px-4"
      >
        <span><EndpointName path={entry.path} title={entry.title} /></span>
        <span className="flex flex-col gap-1">
          {uses.map(({ method, state }) => (
            <span key={method + state} className="flex items-center gap-4">
              <Label kind="method" value={method} />
              <Label kind="state" value={state} />
            </span>
          ))}
        </span>
      </Link>
    </li>
  );
}
