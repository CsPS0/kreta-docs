import { Fragment } from "react";
import { breakable, type Run } from "@/lib/address";
import type { Range } from "@/lib/search";
import { Marked } from "./Marked";

/** How long a run is in the address itself, where a named blank still has its braces. */
const lengthOf = ({ text, blank }: Run) => (blank && text !== "{}" ? text.length + 2 : text.length);

type Props = {
  address: string;
  /** Where `address` starts in the string that `hits` counts in. */
  from?: number;
  hits?: readonly Range[];
};

/** An address that wraps where `breakable` allows it, with its blanks drawn as blanks. A piece longer than the line breaks inside. */
export function AddressText({ address, from = 0, hits }: Props) {
  const pieces = breakable(address);
  const starts = pieces.map((_, i) => from + pieces.slice(0, i).flat().reduce((sum, run) => sum + lengthOf(run), 0));
  return pieces.map((piece, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      <span className="inline-block max-w-full break-all">
        {piece.map((run, j) => {
          const start = starts[i]! + piece.slice(0, j).reduce((sum, before) => sum + lengthOf(before), 0);
          const text = <Marked key={j} text={run.text} from={start} hits={hits} />;
          return run.blank ? (
            <span key={j} className="inline-block min-w-[2.1em] border-b-2 border-dotted border-current text-center font-normal leading-[1.15]">
              {text}
            </span>
          ) : text;
        })}
      </span>
    </Fragment>
  ));
}
