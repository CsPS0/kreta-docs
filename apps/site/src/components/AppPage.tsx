import type { App, Dataset, Usage } from "@kreta-docs/schema";
import Link from "next/link";
import type { ReactNode } from "react";
import { countsOf, countText, relativesOf } from "@/lib/apps";
import { inUseOrder } from "@/lib/compare";
import { huDate } from "@/lib/dates";
import { shortNames } from "@/lib/file-names";
import { GROUPS, GROUP_ORDER } from "@/lib/groups";
import { historyOf, yearAnchor, yearOf } from "@/lib/history";
import { licenseName } from "@/lib/license";
import { repoLink } from "@/lib/repo-link";
import { buildIndex, groupOf, pageOf, type SearchEntry } from "@/lib/search";
import { DataText } from "./DataText";
import { EndpointName } from "./EndpointName";
import { EvidenceLink } from "./EvidenceLink";
import { Label, wordsOf } from "./Label";
import { WhyText } from "./WhyText";

type UsedEndpoint = { entry: SearchEntry; assumed: boolean; usages: Usage[] };

/** One app: what it is, how it signs in, what it is related to, and its endpoints. */
export function AppPage({ ds, app }: { ds: Dataset; app: App }) {
  const byId = new Map(ds.endpoints.map((e) => [e.id, e]));
  const used = buildIndex(ds).endpoints
    .map((entry) => {
      const { address, usage } = byId.get(entry.id)!;
      return { entry, assumed: address === "assumed", usages: usage.filter((u) => u.app === app.slug) };
    })
    .filter(({ usages }) => usages.length > 0);

  return (
    <article className="wrap pb-16 pt-6">
      <p><Link href="/alkalmazasok" className="inline-flex min-h-touch items-center">Alkalmazások</Link></p>
      <h1 className="mt-1 text-h1">{app.name}</h1>
      {app.summary !== undefined && <p className="mt-3 max-w-[60ch] text-lead">{app.summary}</p>}

      <dl className="mt-6 border-t border-line">
        <Fact name="Fajta">{wordsOf({ kind: "app-kind", value: app.kind })}</Fact>
        <Fact name="Állapot">
          <strong>{wordsOf({ kind: "status", value: app.status })}</strong>: {app.statusReason}
        </Fact>
        <Fact name="Licenc">{licenseName(app.license)}</Fact>
        <Fact name="Tároló">
          <a href={app.url} rel="noreferrer">{app.url.replace(/^https:\/\//, "")}</a>
        </Fact>
        {app.website !== undefined && (
          <Fact name="Weboldal">
            <a href={app.website} rel="noreferrer">{app.website.replace(/^https:\/\//, "").replace(/\/$/, "")}</a>
          </Fact>
        )}
        {app.started !== undefined && <Fact name="Tároló létrehozva">{huDate(app.started)}</Fact>}
        <Fact name="Olvasott változat">
          <a href={repoLink(app)} rel="noreferrer">
            {app.repo} (<span className="font-mono">{app.commit.slice(0, 7)}</span>)
          </a>
          , az olvasott változat kelte: {huDate(app.lastActive)}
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
          ? "Egyik projekttel sem rokon, ezért külön forrásnak számít, amikor az oldal a független forrásokat számolja."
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
  const groups = GROUP_ORDER
    .map((group) => ({ group, rows: used.filter(({ entry }) => groupOf(entry) === group) }))
    .filter(({ rows }) => rows.length > 0);
  return (
    <section className="mt-10">
      <h2>Végpontok</h2>
      {used.length === 0 ? (
        <p className="mt-3">A kódjában nincs ismert végpont. Az okát a fenti összefoglaló írja le.</p>
      ) : (
        <p className="mt-3">
          {count}.{" "}
          <Link href={`/alkalmazasok/osszehasonlitas?app=${app.slug}`} prefetch={false}>
            Összehasonlítás más alkalmazásokkal
          </Link>
        </p>
      )}
      {used.length > 0 && (
        <p className="mt-2 max-w-[68ch] text-soft">
          Hogy egy végpont mire való, azt a saját oldala írja le: a nevére kattintva nyílik meg. A cím alatti jelzés
          magára a címre vonatkozik: azt mutatja, hány egymástól független forrásból ismert.
          {used.some((u) => u.assumed) && " A feltételezett cím nincs megerősítve; hogy miért, azt a végpont oldala írja le."}
        </p>
      )}
      {usages.some((u) => u.state === "unchecked") && (
        <p className="mt-2 max-w-[68ch] text-soft">
          Ahol az áll, hogy még nincs átnézve, ott a cím szerepel a kódban, de nincs ellenőrizve, hogy a projekt
          tényleg hívja-e.
        </p>
      )}
      {usages.some((u) => u.method === "unknown") && (
        <p className="mt-2 max-w-[68ch] text-soft">
          A kérdőjel azt jelzi, hogy ennél a projektnél a módszer ismeretlen.
        </p>
      )}
      {groups.length > 1 && (
        <nav id="csoportok" aria-label="Csoportok" className="mt-3 scroll-mt-6">
          <ul className="flex flex-wrap gap-x-7">
            {groups.map(({ group, rows }) => (
              <li key={group}>
                <a href={`#${group}`} className="inline-flex min-h-touch items-center">{GROUPS[group].name} ({rows.length})</a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {groups.map(({ group, rows }) => (
        <section key={group} className="mt-8">
          <header className="flex flex-wrap justify-between gap-x-6 rounded-control bg-sheet px-4 py-3">
            <h3 id={group} className="scroll-mt-6">{GROUPS[group].name}</h3>
            <p className="tabular-nums text-soft">{rows.length} végpont</p>
          </header>
          <ul>{rows.map((row) => <UsedRow key={row.entry.id} app={app} {...row} />)}</ul>
          {groups.length > 1 && (
            <p className="px-1 sm:px-4"><a href="#csoportok" className="inline-flex min-h-touch items-center">Vissza a csoportokhoz</a></p>
          )}
        </section>
      ))}
    </section>
  );
}

/** An endpoint and how sure its address is, and beside it each way the app uses it. */
function UsedRow({ app, entry, assumed, usages }: UsedEndpoint & { app: App }) {
  return (
    <li className="grid gap-x-10 gap-y-2.5 border-b border-line px-1 py-4 sm:px-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div>
        <Link href={pageOf(entry)} prefetch={false} className="group block text-inherit no-underline">
          <EndpointName path={entry.path} title={entry.title} underlined />
        </Link>
        <p className="mt-1 flex flex-wrap gap-x-5 text-soft">
          {entry.confidence && <Label kind="confidence" value={entry.confidence} />}
          {assumed && <Label kind="address" value="assumed" />}
        </p>
      </div>
      <ul className="space-y-5">
        {usages.toSorted(inUseOrder).map((usage, i) => <li key={i}><OneUse app={app} usage={usage} /></li>)}
      </ul>
    </li>
  );
}

function OneUse({ app, usage: { method, state, how, why, evidence } }: { app: App; usage: Usage }) {
  const names = shortNames(evidence.flatMap((e) => ("file" in e ? [e.file] : [])));
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Label kind="method" value={method} />
        <Label kind="state" value={state} />
      </p>
      {how !== undefined && <p className="mt-1.5 max-w-[68ch]"><DataText text={how} /></p>}
      {why && <div className="mt-1.5 max-w-[68ch]"><WhyText why={why} /></div>}
      <ul className="flex flex-wrap gap-x-5 sm:mt-1">
        {evidence.map((e, i) => <li key={i}><EvidenceLink app={app} evidence={e} names={names} /></li>)}
      </ul>
    </>
  );
}
