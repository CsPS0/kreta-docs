import type { Endpoint } from "@kreta-docs/schema";
import { splitPath } from "@/lib/address";
import { AddressText } from "./AddressText";

/** An endpoint in a row: its title, if it has one, above its path. Put it into a link with the class `group`. */
export function EndpointName({ path, title }: Pick<Endpoint, "path" | "title">) {
  const { base, own } = splitPath(path);
  return (
    <>
      {title !== undefined && <span className="block font-bold">{title}</span>}
      <span className="font-mono group-hover:underline">
        <span className="text-soft"><AddressText address={base} /></span>
        <span className={title === undefined ? "font-bold" : ""}><AddressText address={own} /></span>
      </span>
    </>
  );
}
