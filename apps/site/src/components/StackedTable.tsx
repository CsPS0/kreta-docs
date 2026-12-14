import type { ReactNode } from "react";

export type Column<Row> = {
  head: string;
  cell: (row: Row) => ReactNode;
  /** Its share of the width, for example "sm:w-[30%]". */
  width?: string;
  /** On phones, where there is no head, the value needs its name in front of it. */
  named?: boolean;
};

/**
 * A table that becomes stacked rows on phones. The roles are written out, because browsers
 * drop them from a table that is displayed as blocks.
 */
export function StackedTable<Row>({ columns, rows }: { columns: readonly Column<Row>[]; rows: readonly Row[] }) {
  return (
    <table role="table" className="w-full text-left max-sm:block sm:table-fixed">
      <thead role="rowgroup" className="max-sm:sr-only">
        <tr role="row">
          {columns.map(({ head, width = "" }) => (
            <th key={head} role="columnheader" scope="col" className={`border-b border-line py-2 pr-4 ${width}`}>{head}</th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-sm:block">
        {rows.map((row, i) => (
          <tr key={i} role="row" className="border-b border-line max-sm:block max-sm:py-2.5">
            {columns.map(({ head, cell, named }) => (
              <td key={head} role="cell" className="align-top max-sm:block max-sm:empty:hidden sm:py-2 sm:pr-4">
                {named && <span aria-hidden="true" className="text-soft sm:hidden">{head}: </span>}
                {cell(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
