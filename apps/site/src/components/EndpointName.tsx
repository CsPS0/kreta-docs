import type { Endpoint } from "@kreta-docs/schema";
import { splitPath } from "@/lib/address";
import type { hitsIn } from "@/lib/search";
import { AddressText } from "./AddressText";
import { Marked } from "./Marked";

type Props = Pick<Endpoint, "path" | "title"> & {
  hits?: ReturnType<typeof hitsIn>;
  /** Where nothing else in the row shows that its name is a link. */
  underlined?: boolean;
};

/** An endpoint in a row: its title, if it has one, above its path. `hits` are highlighted. Put it into a link with the class `group`. */
export function EndpointName({ path, title, hits, underlined = false }: Props) {
  const { base, own } = splitPath(path);
  return (
    <>
      {title !== undefined && <span className={`block font-bold ${underlined ? "text-link underline" : ""}`}><Marked text={title} hits={hits?.title} /></span>}
      <span className="font-mono group-hover:underline">
        <span className="text-soft"><AddressText address={base} hits={hits?.path} /></span>
        <span className={title === undefined ? "font-bold" : ""}><AddressText address={own} from={base.length} hits={hits?.path} /></span>
      </span>
    </>
  );
}
