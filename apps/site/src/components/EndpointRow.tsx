import Link from "next/link";
import { splitPath } from "@/lib/address";
import { hitsIn, pageOf, type SearchEntry } from "@/lib/search";
import { AddressText } from "./AddressText";
import { Label } from "./Label";
import { Marked } from "./Marked";

/** One endpoint in a list, as an <li>. What matches the query `q` is highlighted. */
export function EndpointRow({ entry, q = "" }: { entry: SearchEntry; q?: string }) {
  const { base, own } = splitPath(entry.path);
  const hits = hitsIn(entry, q);
  return (
    <li>
      <Link
        href={pageOf(entry)}
        prefetch={false}
        className="group grid grid-cols-[4.4rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1 border-b border-line px-1 py-2.5 text-inherit no-underline hover:bg-sheet sm:grid-cols-[4.4rem_minmax(0,1fr)_8rem_5.25rem] sm:px-4"
      >
        <span className="flex flex-col items-start gap-1">
          {entry.methods.map((method) => <Label key={method} kind="method" value={method} />)}
        </span>
        <span className="max-sm:col-span-full max-sm:row-start-1">
          {entry.title !== undefined && (
            <span className="block font-bold"><Marked text={entry.title} hits={hits.title} /></span>
          )}
          <span className="font-mono text-base group-hover:underline">
            <span className="text-soft"><AddressText address={base} hits={hits.path} /></span>
            <span className={entry.title === undefined ? "font-bold" : ""}>
              <AddressText address={own} from={base.length} hits={hits.path} />
            </span>
          </span>
        </span>
        {entry.confidence ? <Label kind="confidence" value={entry.confidence} /> : <span />}
        <span className="text-small tabular-nums text-soft max-sm:col-span-full sm:text-right">
          {entry.apps.length > 0 ? `${entry.apps.length} projekt` : "csak leírás"}
        </span>
      </Link>
    </li>
  );
}
