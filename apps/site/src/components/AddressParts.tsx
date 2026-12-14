import type { Endpoint } from "@kreta-docs/schema";
import { shownHost, splitPath } from "@/lib/address";
import { AddressText } from "./AddressText";
import { GROUPS } from "@/lib/groups";

type Props = Pick<Endpoint, "host" | "path" | "group" | "title">;

/** An endpoint's address taken apart, with what each part is written under it. Made for the board. */
export function AddressParts({ host, path, group, title }: Props) {
  const { base, own } = splitPath(path);
  return (
    <dl className="flex flex-wrap gap-y-5 font-mono text-chalk max-sm:flex-col">
      <Part address={shownHost(host)} note={host === "school" ? "az iskola saját címe" : "közös szerver"} />
      {base && <Part address={base} note={GROUPS[group].name} className="[--draw-delay:.12s]" />}
      <Part address={own} note={title ?? "maga a végpont"} own className="[--draw-delay:.24s]" />
    </dl>
  );
}

function Part({ address, note, own = false, className = "" }: {
  address: string; note: string; own?: boolean; className?: string;
}) {
  return (
    <div className={`group flex min-w-0 max-w-full flex-col ${className}`}>
      <dt className={`pr-[.05em] text-address max-sm:text-address-phone ${own ? "font-bold" : ""}`}>
        <AddressText address={address} />
      </dt>
      <dd
        className={`mt-[.4rem] border-t-2 pr-3 pt-[.4rem] font-sans text-small motion-safe:animate-draw [animation-delay:var(--draw-delay,0s)] sm:group-not-first:ml-[3px] ${
          own ? "border-chalk text-chalk" : "border-board-line text-chalk-soft"}`}
      >
        {note}
      </dd>
    </div>
  );
}
