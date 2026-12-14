import type { FieldList, Operation, Param } from "@kreta-docs/schema";
import { listsOf, typeOf } from "@/lib/field-lists";
import { CodeName } from "./CodeName";
import { CopyButton } from "./CopyButton";
import { DataText } from "./DataText";
import { FieldTable } from "./FieldTable";
import { Label } from "./Label";
import { StackedTable } from "./StackedTable";

const PLACES: Record<Param["in"], string> = { path: "útvonal", query: "lekérdezés", header: "fejléc", body: "törzs" };

const isRequired = (required: Param["required"]) => (required === "unknown" ? "nem ismert" : required ? "igen" : "nem");

type Props = {
  operation: Operation;
  fields: readonly FieldList[];
  /** Where an endpoint has several methods, each says by itself what it does to the data. */
  withEffect: boolean;
};

/** How to call an endpoint with one method, and what comes back. */
export function OperationBlock({ operation, fields, withEffect }: Props) {
  const { method, effect, params, response, responseNote, errors } = operation;
  return (
    <section className="rounded-control border-[1.5px] border-line p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h2 className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Label kind="method" value={method} /> <span>Kérés és válasz</span>
        </h2>
        {withEffect && <Label kind="effect" value={effect} />}
      </div>

      {method === "unknown" && <><h3 className={HEADING}>Módszer</h3><NotKnown /></>}

      <h3 className={HEADING}>Paraméterek</h3>
      {params.length > 0 ? <ParamTable params={params} /> : method === "unknown" ? <NotKnown /> : <p>Nincs ismert paramétere.</p>}

      {response === undefined ? (
        <>
          <h3 className={HEADING}>Válasz</h3>
          {responseNote ? <p className="max-w-[68ch]"><DataText text={responseNote} /></p> : <NotKnown />}
        </>
      ) : (
        <Answer response={response} note={responseNote} fields={fields} prefix={method.toLowerCase()} />
      )}

      {errors.length > 0 && (
        <>
          <h3 className={HEADING}>Hibák</h3>
          <ul className="max-w-[68ch] list-disc space-y-1.5 pl-5">
            {errors.map((error, i) => <li key={i}><DataText text={error} /></li>)}
          </ul>
        </>
      )}
    </section>
  );
}

const HEADING = "mb-2 mt-6";

const NotKnown = () => <p className="text-soft">Nem ismert.</p>;

function ParamTable({ params }: { params: readonly Param[] }) {
  return (
    <StackedTable
      rows={params}
      columns={[
        { head: "Név", width: "sm:w-[28%]", cell: ({ name }) => <CodeName name={name} /> },
        { head: "Hol", width: "sm:w-[7.5rem]", named: true, cell: (param) => PLACES[param.in] },
        { head: "Kötelező", width: "sm:w-[7.5rem]", named: true, cell: ({ required }) => isRequired(required) },
        { head: "Megjegyzés", cell: ({ note }) => note && <DataText text={note} /> },
      ]}
    />
  );
}

/** The answer's fields, a table for each list inside it, and an invented example. */
function Answer({ response, note, fields, prefix }: {
  response: string; note?: string; fields: readonly FieldList[]; prefix: string;
}) {
  const [own, ...nested] = listsOf(response, fields);
  const { list } = typeOf(response);
  const idOf = (name: string) => `${prefix}-${name}`;
  const sample = JSON.stringify(list ? [own.sample] : own.sample, null, 2);
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-x-8">
      <div>
        <h3 className={HEADING}>A válasz mezői</h3>
        {note && <p className="mb-2"><DataText text={note} /></p>}
        {list && <p className="mb-2">A válasz lista, egy elemének mezői:</p>}
        <div id={idOf(own.name)}><FieldTable list={own} idOf={idOf} /></div>
        {nested.map((inner) => (
          <div key={inner.name} id={idOf(inner.name)}>
            <h4 className="mb-1 mt-6 font-bold"><CodeName name={inner.name} /></h4>
            <FieldTable list={inner} idOf={idOf} />
          </div>
        ))}
      </div>
      <div>
        <h3 className={HEADING}>Minta, kitalált adatokkal</h3>
        <pre tabIndex={0} role="region" aria-label="Minta" className="mb-3 overflow-x-auto rounded-control bg-sheet p-4 font-mono text-small leading-[1.55]">
          {sample}
        </pre>
        <CopyButton text={sample} label="Minta másolása" instead="Jelöld ki a mintát." on="paper" />
      </div>
    </div>
  );
}
