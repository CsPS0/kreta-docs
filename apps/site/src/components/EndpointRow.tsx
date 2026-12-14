import Link from "next/link";
import { hitsIn, pageOf, type SearchEntry } from "@/lib/search";
import { EndpointName } from "./EndpointName";
import { Label } from "./Label";

/** One endpoint in a list, as an <li>. What matches the query `q` is highlighted. */
export function EndpointRow({ entry, q = "" }: { entry: SearchEntry; q?: string }) {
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
          <EndpointName path={entry.path} title={entry.title} hits={hitsIn(entry, q)} />
        </span>
        {entry.confidence ? <Label kind="confidence" value={entry.confidence} /> : <span />}
        <span className="text-small tabular-nums text-soft max-sm:col-span-full sm:text-right">
          {entry.apps.length > 0 ? `${entry.apps.length} projekt` : "csak leírás"}
        </span>
      </Link>
    </li>
  );
}
