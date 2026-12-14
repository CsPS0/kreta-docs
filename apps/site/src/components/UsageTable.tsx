import Link from "next/link";
import type { App, Usage } from "@kreta-docs/schema";
import { shortNames } from "@/lib/file-names";
import { DataText } from "./DataText";
import { EvidenceLink } from "./EvidenceLink";
import { Label } from "./Label";
import { StackedTable, type Column } from "./StackedTable";
import { WhyText } from "./WhyText";

const STATES: readonly (readonly [Usage["state"], string])[] = [
  ["called", "Hívják"],
  ["unchecked", "Benne van a kódjukban, de még nem néztük meg, hogyan hívják"],
  ["defined-only", "Benne van, de nem hívják"],
  ["docs-only", "Csak a leírásukban szerepel"],
];

const SHOWN = 8;

type Row = { usage: Usage; app: App };

/** The projects that know an endpoint, by what they do with it. After the first eight the rest is folded. */
export function UsageTable({ usage, apps }: { usage: readonly Usage[]; apps: readonly App[] }) {
  const rows = usage
    .map((u): Row => {
      const app = apps.find(({ slug }) => slug === u.app);
      if (!app) throw new Error(`There is no app "${u.app}"`);
      return { usage: u, app };
    })
    .sort((a, b) => a.app.name.localeCompare(b.app.name, "hu"));

  return (
    <>
      {usage.every(({ state }) => state === "docs-only") && (
        <p>Egyik átnézett alkalmazás kódjában sem találtuk meg.</p>
      )}
      {STATES.map(([state, heading]) => {
        const own = rows.filter((row) => row.usage.state === state);
        if (own.length === 0) return null;
        const [shown, folded] = [own.slice(0, SHOWN), own.slice(SHOWN)];
        return (
          <section key={state} className="mt-6">
            <h3 className="mb-2">{heading} ({own.length})</h3>
            <StackedTable columns={columnsFor(shown, state)} rows={shown} />
            {folded.length > 0 && (
              <details className="mt-2">
                <summary className="w-fit cursor-pointer py-2.5 font-bold text-link hover:underline">
                  További {folded.length} projekt
                </summary>
                <StackedTable columns={columnsFor(folded, state)} rows={folded} />
              </details>
            )}
          </section>
        );
      })}
    </>
  );
}

/** A column that would be empty in every row is left out. What only a description holds is neither code nor use. */
function columnsFor(rows: readonly Row[], state: Usage["state"]): Column<Row>[] {
  const [use, place] = state === "docs-only" ? ["Megjegyzés", "Hol a leírásban"] : ["Mire használja", "Hol a kódban"];
  const methods = rows.some(({ usage }) => usage.method !== "unknown");
  const uses = rows.some(({ usage }) => usage.how !== undefined || usage.why !== undefined);
  return [
    { head: "Projekt", width: uses ? "sm:w-[24%]" : "sm:w-[40%]", cell: ({ app }) => <Project app={app} /> },
    ...(methods ? [{ head: "Módszer", width: "sm:w-[6.5rem]", cell: ({ usage }: Row) => usage.method !== "unknown" && <Label kind="method" value={usage.method} /> }] : []),
    ...(uses ? [{ head: use, wide: true, cell: ({ usage }: Row) => <Use usage={usage} /> }] : []),
    { head: place, width: uses ? "sm:w-[27%]" : "", wide: true, cell: ({ usage, app }) => <Places usage={usage} app={app} /> },
  ];
}

function Project({ app }: { app: App }) {
  return (
    <>
      <Link href={`/alkalmazasok/${app.slug}`} prefetch={false} className="font-bold max-sm:inline-flex max-sm:min-h-touch max-sm:items-center">
        {app.name}
      </Link>
      <span className="block text-small text-soft">{app.repo}</span>
    </>
  );
}

function Use({ usage }: { usage: Usage }) {
  return (
    <>
      {usage.how !== undefined && <p><DataText text={usage.how} /></p>}
      {usage.why && <WhyText why={usage.why} />}
    </>
  );
}

function Places({ usage, app }: Row) {
  const names = shortNames(usage.evidence.flatMap((e) => ("file" in e ? [e.file] : [])));
  return (
    <ul className="max-sm:flex max-sm:flex-wrap max-sm:gap-x-5">
      {usage.evidence.map((evidence, i) => <li key={i}><EvidenceLink app={app} evidence={evidence} names={names} /></li>)}
    </ul>
  );
}
