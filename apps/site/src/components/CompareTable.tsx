import type { Usage } from "@kreta-docs/schema";
import Link from "next/link";
import type { CSSProperties } from "react";
import { countText } from "@/lib/apps";
import { articleOf } from "@/lib/article";
import { agree, compare, MOST_APPS, TOO_MANY, type CompareData, type CompareRow, type Use } from "@/lib/compare";
import { GROUPS, GROUP_ORDER } from "@/lib/groups";
import { EndpointName } from "./EndpointName";
import { Mark, wordsOf } from "./Label";

type State = Usage["state"] | null;
type Props = { data: CompareData; apps: string[]; onlyDifferent: boolean };

/** What the signs mean, what the comparison says in one sentence, and the table, if there is anything to show in it. */
export function CompareTable({ data, apps, onlyDifferent }: Props) {
  const refused = apps.length > MOST_APPS;
  const all = refused ? [] : compare(data, apps);
  const different = all.filter((row) => !agree(row));
  const narrowed = onlyDifferent && apps.length > 1;
  const rows = narrowed ? different : all;
  const without = refused ? [] : data.apps.filter((app) => app.endpoints === 0 && apps.includes(app.slug));
  return (
    <>
      {all.length > 0 && <Legend rows={all} />}
      {without.map(({ slug, name }) => (
        <p key={slug} className="mt-3 max-w-[76ch]">
          {`${articleOf(name) === "az" ? "Az" : "A"} ${name} kódjában nem találtunk végpontot; az okát `}
          <Link href={`/alkalmazasok/${slug}`} prefetch={false}>az oldala</Link> írja le.
        </p>
      ))}
      <p role="status" className={`mt-6 ${refused ? "font-bold" : ""}`}>
        {refused ? `${TOO_MANY}. Vegyél ki belőlük.` : summaryOf(apps.length, all.length, different.length, narrowed)}
      </p>
      {rows.length > 0 && <Table data={data} apps={apps} rows={rows} />}
    </>
  );
}

function summaryOf(apps: number, all: number, different: number, narrowed: boolean): string {
  if (apps === 0) return "Válassz legalább egy alkalmazást.";
  if (all === 0) return "Nincs mit összehasonlítani.";
  if (apps === 1) return `${all} végpont. Az összehasonlításhoz válassz még egy alkalmazást.`;
  if (narrowed && different > 0) return `${different} eltérő sor ${articleOf(all)} ${all} közül.`;
  return `${all} végpontot jegyeztünk fel legalább az egyiknél; ${
    different === 0 ? "minden sorban ugyanaz áll mindegyiknél" : `${different} sorban nem ugyanaz áll mindegyiknél`}.`;
}

const CELL = "border-b border-line px-2 py-1.5 sm:px-3";

/** Scrolls inside its own box, so that the names of the apps and of the endpoints stay in sight. */
function Table({ data, apps, rows }: { data: CompareData; apps: string[]; rows: CompareRow[] }) {
  const entries = new Map(data.endpoints.map((e) => [e.id, e]));
  const columns = apps.map((slug) => data.apps.find((app) => app.slug === slug)!);
  return (
    <div
      role="region"
      aria-label="Összehasonlítás"
      tabIndex={0}
      className="relative mt-4 max-h-[85dvh] scroll-pl-[10rem] scroll-pt-24 overflow-auto rounded-control border border-line sm:scroll-pl-[19rem]"
    >
      <table
        style={{ "--apps": apps.length } as CSSProperties}
        className="w-full min-w-[calc(10rem+var(--apps)*6rem)] table-fixed border-separate border-spacing-0 text-left sm:min-w-[calc(19rem+var(--apps)*7.5rem)]"
      >
        <caption className="sr-only">Melyik végpont melyik alkalmazásban szerepel</caption>
        <colgroup>
          <col />
          {apps.map((slug) => <col key={slug} className="w-[6rem] sm:w-[7.5rem]" />)}
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={`${CELL} sticky left-0 top-0 z-3 bg-paper align-bottom`}>Végpont</th>
            {columns.map((app) => (
              <th key={app.slug} scope="col" className={`${CELL} sticky top-0 z-2 bg-paper align-bottom`}>
                <Link href={`/alkalmazasok/${app.slug}`} prefetch={false} className="inline-flex min-h-touch items-end leading-tight max-sm:text-small">
                  {app.name}
                </Link>
              </th>
            ))}
          </tr>
          {/* Not in the headers: they stay in sight, and a screen reader says them again in every cell. */}
          <tr className="text-small text-soft">
            <th scope="row" className={`${CELL} sticky left-0 z-1 bg-paper align-top font-normal`}>Összesen</th>
            {columns.map((app) => <td key={app.slug} className={`${CELL} align-top tabular-nums`}>{countText(app)}</td>)}
          </tr>
        </thead>
        {GROUP_ORDER.map((group) => {
          const ofGroup = rows.filter(({ endpoint }) => endpoint.startsWith(`${group}/`));
          return ofGroup.length > 0 && (
            <tbody key={group}>
              <tr>
                <th scope="rowgroup" colSpan={apps.length + 1} className={`${CELL} bg-sheet`}>
                  <span className="sticky left-2 inline-block sm:left-3">{GROUPS[group].name}</span>
                </th>
              </tr>
              {ofGroup.map(({ endpoint, cells }) => (
                <tr key={endpoint} className="group/row">
                  <th scope="row" className={`${CELL} sticky left-0 z-1 bg-paper font-normal group-hover/row:bg-sheet`}>
                    <Link
                      href={`/vegpontok/${endpoint}`}
                      prefetch={false}
                      className="group block py-1 text-small text-inherit no-underline [&_span]:whitespace-normal"
                    >
                      <EndpointName {...entries.get(endpoint)!} />
                    </Link>
                  </th>
                  {cells.map((uses, i) => (
                    <td key={apps[i]} className={`${CELL} group-hover/row:bg-sheet`}>
                      {uses.length === 0 ? <UseSign state={null} /> : uses.map((use) => <UseSign key={use.method ?? ""} {...use} />)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

const wordsFor = (state: State): string => (state === null ? "nem találtuk" : wordsOf({ kind: "state", value: state }));

const Sign = ({ state }: { state: State }) => (
  <span aria-hidden="true" className="inline-flex size-5 flex-none scale-130 items-center justify-center align-middle">
    {state === null ? <span className="h-[1.5px] w-2 bg-soft" /> : <Mark kind="state" value={state} />}
  </span>
);

/** A sign with its method, if it has one, and the same in words. */
const UseSign = ({ method, state }: { method?: Use["method"]; state: State }) => (
  <span className="flex items-center gap-1">
    <Sign state={state} />
    {method && <span aria-hidden="true" className="font-mono text-label font-bold">{method === "unknown" ? "?" : method}</span>}
    <span className="sr-only">
      {method && `${method === "unknown" ? "ismeretlen módszer" : method}: `}{wordsFor(state)}
    </span>
  </span>
);

const LEGEND: [State, string][] = [
  ["called", "a kódja elküldi a kérést, vagy megnyitja a címet"],
  ["defined-only", "a cím megvan a kódjában, de semmi nem használja"],
  ["unchecked", "a cím megvan a kódjában, de még nem tudjuk, hívja-e"],
  ["docs-only", "a projekt leírja, a kódja nem használja"],
  [null, "ennél az alkalmazásnál nem jegyeztük fel ezt a címet"],
];

/** What the cells mean, only what the chosen apps have. */
function Legend({ rows }: { rows: CompareRow[] }) {
  const cells = rows.flatMap((row) => row.cells);
  const uses = cells.flat();
  const states = new Set<State>(uses.map((use) => use.state));
  if (cells.some((cell) => cell.length === 0)) states.add(null);
  return (
    <>
      <dl className="mt-4 grid gap-x-8 gap-y-1.5 text-small lg:grid-cols-2">
        {LEGEND.filter(([state]) => states.has(state)).map(([state, meaning]) => (
          <div key={state} className="flex gap-x-2.5">
            <dt className="contents">
              <Sign state={state} />
              <span className="sr-only">{wordsFor(state)}</span>
            </dt>
            <dd><strong aria-hidden="true">{wordsFor(state)}: </strong>{meaning}</dd>
          </div>
        ))}
      </dl>
      {states.has(null) && (
        <p className="mt-3 max-w-[76ch]">
          A vonal nem azt jelenti, hogy az alkalmazás nem tudja az adott dolgot: ugyanazt az adatot más végponton vagy egy
          másik programkönyvtáron át is lekérheti, és mi is átsiklhattunk a cím fölött.
        </p>
      )}
      {uses.some((use) => use.method) && (
        <p className="mt-3 max-w-[76ch] text-small">
          Ahol egy címnek több módszere is van, a jel mellett az áll, amelyiket az alkalmazásnál feljegyeztük.
          {uses.some((use) => use.method === "unknown") && " A kérdőjel azt jelzi, hogy a módszert nem ismerjük."}
        </p>
      )}
    </>
  );
}
