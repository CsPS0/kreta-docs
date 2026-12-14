import type { FieldList } from "@kreta-docs/schema";

export type FieldType = { base: string; list: boolean; optional: boolean };

/** "Sor[]?" is an optional list of Sor. */
export const typeOf = (type: string): FieldType => ({
  base: type.replace(/(\[\])?\??$/, ""),
  list: /\[\]\??$/.test(type),
  optional: type.endsWith("?"),
});

/** The field list an answer names, then every list its fields lead to, each once even if they go in circles. */
export function listsOf(response: string, all: readonly FieldList[]): [FieldList, ...FieldList[]] {
  const byName = new Map(all.map((list) => [list.name, list]));
  const first = byName.get(typeOf(response).base);
  if (!first) throw new Error(`There is no field list "${response}"`);
  const found = new Set([first]);
  for (const list of found)
    for (const { type } of list.fields) {
      const inner = byName.get(typeOf(type).base);
      if (inner) found.add(inner);
    }
  const [, ...nested] = found;
  return [first, ...nested];
}
