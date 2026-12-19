import Link from "next/link";
import { AddressSearch } from "@/components/AddressSearch";
import { GROUPS } from "@/lib/groups";
import { groupCounts, siteCounts } from "@/lib/counts";
import { getData } from "@/lib/data";
import { buildIndex } from "@/lib/search";

/** The example that is taken apart in the hero: the grades, the address most readers know. */
const EXAMPLE = "mobile/sajat-ertekelesek";

export default function Home() {
  const data = getData();
  const { endpoints, projects, sources } = siteCounts(data);
  const index = buildIndex(data);
  const reviewed = data.endpoints.filter((e) => e.reviewed).length;
  const verified = data.endpoints.filter((e) => e.verified).length;
  const example = index.endpoints.find((e) => e.id === EXAMPLE);

  return (
    <>
      <section className="bg-board text-chalk">
        <div className="wrap pb-section pt-[clamp(2rem,6vw,4rem)]">
          <h1 className="max-w-[22ch] text-display tracking-[-0.01em]">
            Melyik Kréta-cím mire való, és melyik alkalmazás használja
          </h1>
          <p className="mt-4 max-w-[60ch] text-lead text-chalk-soft">
            Nem hivatalos leírás fejlesztőknek: {endpoints}&nbsp;végpont, {projects}&nbsp;nyilvános projekt
            és {sources}&nbsp;nem hivatalos leírás alapján.
          </p>
          <p className="mt-3 max-w-[60ch] text-chalk-soft">
            Ha a jegyeidet vagy a hiányzásaidat keresed, ez nem az: lépj be az iskolád Krétájába vagy a hivatalos
            alkalmazásba. Ez az oldal azoknak szól, akik saját programot írnak, amely a Krétából olvas.
          </p>
          <p className="mt-3 max-w-[60ch] text-chalk-soft">
            A Krétát a legtöbb iskola és óvoda használja. A főiskolák és az egyetemek a Neptunt használják, arról ez
            az oldal nem szól.
          </p>
          <AddressSearch index={index} example={example} />
        </div>
      </section>

      <section className="wrap py-section">
        <p className="mb-8 max-w-[68ch] border-l-4 border-line pl-4">
          <strong>Az adatokat még senki nem ellenőrizte rendesen.</strong> A leírások a projektek kódjából és
          leírásaiból készültek, és bármelyik lehet hibás, használhatatlan, vagy egyáltalán nem működik. Ember által
          átnézett végpont: {reviewed}/{endpoints}, valódi fiókkal kipróbált: {verified}/{endpoints}. Ha ráérsz, nézz át
          néhányat a közösség kedvéért: a lépéseket a{" "}
          <a href="https://github.com/CsPS0/kreta-docs/blob/main/CONTRIBUTING.md#átnézés" rel="noreferrer">közreműködési útmutató</a> írja le.
        </p>
        <p className="mb-8 max-w-[68ch]">
          Első klienst írsz? Kezdd a <Link href="/bejelentkezes" prefetch={false}>Bejelentkezés</Link> oldallal, aztán
          nézd meg a <Link href={`/vegpontok/${EXAMPLE}`} prefetch={false}>Jegyek és értékelések</Link> végpontot.{" "}
          Valódi fiók nélküli próbához ott a <Link href="/gyakorloszerver" prefetch={false}>Gyakorlószerver</Link>.
          A teljes lista <a href="/openapi.json">OpenAPI-fájlként</a> is letölthető.
        </p>
        <h2>Végpontok csoportonként</h2>
        <ul className="mt-5">
          {groupCounts(data).map(({ group, count }) => (
            <li key={group}>
              <Link
                href={`/vegpontok?csoport=${group}`}
                prefetch={false}
                className="group grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-0.5 border-t border-line py-3.5 text-inherit no-underline sm:grid-cols-[15rem_1fr_auto]"
              >
                <strong className="text-link group-hover:underline">{GROUPS[group].name}</strong>
                <span className="col-span-full row-start-2 sm:col-span-1 sm:row-start-auto">{GROUPS[group].about}</span>
                <span className="min-w-[3ch] text-right tabular-nums">{count}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="border-t border-line pt-3.5">
          Hogyan változott a Kréta, az API és az alkalmazások köre az évek során:{" "}
          <Link href="/tortenet" prefetch={false} className="-my-2.5 inline-block py-2.5 font-bold">Történet</Link>
        </p>
        <h2 className="mt-section">Más leírások</h2>
        <p className="mt-3 max-w-[68ch]">
          Ez nem az egyetlen leírás a Kréta API-ról. Az alábbiak is elérhetők, és mind forrásai ennek az oldalnak; hogy
          melyik mit fed le, a <Link href="/forrasok#leirasok" prefetch={false}>Források</Link> oldalon olvasható.
        </p>
        <ul className="mt-3">
          {data.sources.map((s) => (
            <li key={s.slug} className="border-t border-line py-2.5">
              <a href={s.url} rel="noreferrer">{s.name}</a>
              {s.era === "v1" && <span className="text-soft"> (a régi, v1-es API)</span>}
              {s.slug === "tudasbazis" && <span className="text-soft"> (a Kréta hivatalos tudásbázisa)</span>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
