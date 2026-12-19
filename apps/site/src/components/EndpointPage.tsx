import Link from "next/link";
import type { Dataset, Endpoint } from "@kreta-docs/schema";
import { namedPath, shownHost } from "@/lib/address";
import { newestUse } from "@/lib/counts";
import { huDate } from "@/lib/dates";
import { headingOf } from "@/lib/endpoint-metadata";
import { GROUPS, loginOf } from "@/lib/groups";
import { practiceCurl } from "@/lib/practice";
import { oneStepAway } from "@/lib/related";
import { buildIndex } from "@/lib/search";
import { AddressParts } from "./AddressParts";
import { Code } from "./Code";
import { CopyButton } from "./CopyButton";
import { DataText } from "./DataText";
import { EndpointRow } from "./EndpointRow";
import { Label } from "./Label";
import { OperationBlock } from "./OperationBlock";
import { EndpointSources } from "./EndpointSources";
import { UsageTable } from "./UsageTable";
import { WhyText } from "./WhyText";

const MOST_RELATIVES = 8;

/** Everything the data knows about one endpoint. */
export function EndpointPage({ endpoint, data }: { endpoint: Endpoint; data: Dataset }) {
  const { id, host, group, address, addressNote, summary, why, operations, quirks, usage, sources, reviewed, verified } = endpoint;
  const path = namedPath(endpoint);
  const fullAddress = `https://${shownHost(host)}${path}`;
  const effects = [...new Set(operations.map(({ effect }) => effect))];
  const login = loginOf(endpoint);
  const curlCommand = practiceCurl(endpoint, data);
  const relatives = oneStepAway(endpoint, data.endpoints);
  const near = relatives.slice(0, MOST_RELATIVES);
  const entries = new Map(buildIndex({ ...data, endpoints: [endpoint, ...near] }).endpoints.map((entry) => [entry.id, entry]));
  const confidence = entries.get(id)?.confidence;
  const newest = newestUse(endpoint, data);

  return (
    <article>
      <div className="bg-board text-chalk">
        <div className="wrap pb-8 pt-4">
          <p>
            <Link href={`/vegpontok?csoport=${group}`} prefetch={false} className="inline-flex min-h-touch items-center text-chalk-soft">
              {GROUPS[group].name}
            </Link>
          </p>
          <h1 className="mb-6 mt-1 text-h1">{headingOf(endpoint)}</h1>
          <AddressParts host={host} path={path} group={group} />
          <div className="mt-6">
            <CopyButton
              text={fullAddress}
              label="Cím másolása"
              instead={<>Jelöld ki innen: <code className="select-all font-mono">{fullAddress}</code></>}
              on="board"
            />
          </div>
          {(address === "assumed" || addressNote) && (
            <p className="mt-5 max-w-[68ch]">
              {address === "assumed" && <strong>A cím nincs megerősítve. </strong>}
              {addressNote && <DataText text={addressNote} on="board" />}
            </p>
          )}
        </div>
      </div>

      <div className="wrap">
        <div className="flex flex-wrap gap-x-7 gap-y-2.5 border-b border-line py-4">
          {confidence && <Label kind="confidence" value={confidence} />}
          {effects.map((effect) => <Label key={effect} kind="effect" value={effect} />)}
          {!reviewed && <Label kind="review" value={reviewed} />}
          <Link href="/forrasok#cimkek" prefetch={false} className="text-small">Mit jelentenek a címkék?</Link>
        </div>
        {newest && (
          <p className="pt-3 text-small text-soft">
            A legfrissebb olvasott kód, amelyben szerepel: {newest.name}, {huDate(newest.date)}{" "}
            {verified
              ? `Valódi fiókkal kipróbálva: ${huDate(verified.date)} (fiók: ${verified.accounts}).`
              : "Valódi fiókkal nincs kipróbálva."}
          </p>
        )}

        <div className="space-y-10 pb-16 pt-8">
          <section>
            <h2 className="mb-3">Mire való</h2>
            {summary
              ? <p className="max-w-[68ch]"><DataText text={summary} /></p>
              : <p className="text-soft">Ehhez a végponthoz még nem készült leírás.</p>}
            {why && (
              <div className="mt-4 max-w-[68ch] border-l-4 border-chalk-soft pl-4"><WhyText why={why} /></div>
            )}
          </section>

          {login && (
            <section>
              <h2 className="mb-3">Bejelentkezés</h2>
              <p className="max-w-[68ch]"><DataText text={login} /></p>
              <p>
                <Link href="/bejelentkezes" prefetch={false} className="inline-flex min-h-touch items-center">
                  A bejelentkezés lépései
                </Link>
              </p>
            </section>
          )}

          {operations.map((operation) => (
            <OperationBlock
              key={operation.method}
              operation={operation}
              fields={data.fields}
              several={operations.length > 1}
              called={usage.some(({ state, method }) => state === "called" && method === operation.method && method !== "unknown")}
            />
          ))}

          <p className="max-w-[68ch]">
            A minden végponton előforduló hibák (például a 401 és a 403), és hogy a kliensek mit kezdenek velük:{" "}
            <Link href="/bejelentkezes#elutasitas" prefetch={false}>Ha a Kréta elutasít egy kérést</Link>. Hogyan
            változott az API az évek során: <Link href="/tortenet" prefetch={false}>Történet</Link>.
          </p>

          {!curlCommand && (
            <p className="max-w-[68ch] text-soft">
              {group === "idp" ? (
                <>
                  A <Link href="/gyakorloszerver#fiokok" prefetch={false}>gyakorlószerveren</Link> ez a belépés része:
                  egy kitalált fiókkal a böngészőben végigjárható.
                </>
              ) : (
                <>A <Link href="/gyakorloszerver" prefetch={false}>gyakorlószerver</Link> erre a végpontra még nem válaszol.</>
              )}
            </p>
          )}

          {curlCommand && (
            <section>
              <h2 className="mb-3">Kipróbálás a gyakorlószerveren</h2>
              <p className="max-w-[68ch]">
                Elindított helyi <Link href="/gyakorloszerver" prefetch={false}>gyakorlószerverrel</Link> azonnal
                kipróbálható{group === "global" || group === "config" ? " token nélkül" : <> <code>minta.anna</code> fix teszttokenjével</>}:
              </p>
              <div className="mt-3">
                <CopyButton
                  text={curlCommand}
                  label="Parancs másolása"
                  instead={<>Jelöld ki innen: <code className="select-all break-all font-mono">{curlCommand}</code></>}
                  on="paper"
                />
              </div>
              <pre
                role="region"
                tabIndex={0}
                aria-label="Kipróbálás curl paranccsal"
                className="mt-3 max-w-[68ch] overflow-x-auto rounded-control bg-sheet p-4 font-mono text-small leading-relaxed"
              >
                <Code code={curlCommand} lang="bash" />
              </pre>
            </section>
          )}

          {quirks.length > 0 && (
            <section>
              <h2 className="mb-3">Amire figyelni kell</h2>
              <ul className="max-w-[68ch] list-disc space-y-2 pl-5">
                {quirks.map((quirk, i) => <li key={i}><DataText text={quirk} /></li>)}
              </ul>
            </section>
          )}

          <section>
            <h2 className="mb-3">Melyik alkalmazás használja</h2>
            <UsageTable usage={usage} apps={data.apps} />
          </section>

          {sources.length > 0 && (
            <section>
              <h2 className="mb-3">Források</h2>
              <EndpointSources slugs={sources} sources={data.sources} />
            </section>
          )}

          {near.length > 0 && (
            <section>
              <h2 className="mb-3">Egy lépéssel arrébb</h2>
              <ul>{near.map(({ id }) => <EndpointRow key={id} entry={entries.get(id)!} />)}</ul>
              {relatives.length > near.length && (
                <p className="mt-3">
                  További {relatives.length - near.length} rokon végpont van.{" "}
                  <Link href={`/vegpontok?csoport=${group}`} prefetch={false} className="inline-flex min-h-touch items-center">
                    A csoport összes végpontja
                  </Link>
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </article>
  );
}
