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
  const example = index.endpoints.find((e) => e.id === EXAMPLE);

  return (
    <>
      <section className="bg-board text-chalk">
        <div className="wrap pb-section pt-[clamp(2rem,6vw,4rem)]">
          <h1 className="max-w-[22ch] text-display tracking-[-0.01em]">
            Melyik Kréta-cím mire való, és melyik alkalmazás használja
          </h1>
          <p className="mt-4 max-w-[60ch] text-lead text-chalk-soft">
            Nem hivatalos leírás fejlesztőknek: {endpoints}&nbsp;végpont, {projects}&nbsp;nyilvános projekt kódjából
            és {sources}&nbsp;leírásból összegyűjtve.
          </p>
          <AddressSearch index={index} example={example} />
        </div>
      </section>

      <section className="wrap py-section">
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
          <Link href="/tortenet" prefetch={false} className="inline-flex min-h-touch items-center font-bold">Történet</Link>
        </p>
      </section>
    </>
  );
}
