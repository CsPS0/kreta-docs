import type { FieldList } from "@kreta-docs/schema";
import { typeOf } from "@/lib/field-lists";
import { CodeName } from "./CodeName";
import { DataText } from "./DataText";
import { StackedTable } from "./StackedTable";

const TYPES: Record<string, string> = {
  string: "szöveg", integer: "egész szám", number: "szám", boolean: "igaz vagy hamis", datetime: "időpont", unknown: "nem ismert",
};

/** The fields of one list. `idOf` gives the place of another list's table on the page. */
export function FieldTable({ list, idOf }: { list: FieldList; idOf: (name: string) => string }) {
  return (
    <StackedTable
      rows={list.fields}
      columns={[
        { head: "Mező", width: "sm:w-[36%]", cell: ({ name }) => <CodeName name={name} /> },
        { head: "Típus", width: "sm:w-[28%]", cell: ({ type }) => <TypeName type={type} idOf={idOf} /> },
        { head: "Jelentés", wide: true, cell: ({ note }) => note && <DataText text={note} /> },
      ]}
    />
  );
}

function TypeName({ type, idOf }: { type: string; idOf: (name: string) => string }) {
  const { base, list, optional } = typeOf(type);
  const name = TYPES[base] ?? <a href={`#${idOf(base)}`} className="max-sm:inline-flex max-sm:min-h-touch max-sm:items-center"><CodeName name={base} /></a>;
  return <>{list ? <>lista ({name})</> : name}{optional && ", lehet\u00a0üres"}</>;
}
