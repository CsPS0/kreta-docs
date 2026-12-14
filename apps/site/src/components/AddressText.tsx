import { Fragment } from "react";
import { breakable } from "@/lib/address";

/** An address that wraps only where `breakable` allows it, with its blanks drawn as blanks. */
export function AddressText({ address }: { address: string }) {
  return breakable(address).map((piece, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      <span className="whitespace-nowrap">
        {piece.map(({ text, blank }, j) =>
          blank ? (
            <span key={j} className="inline-block min-w-[2.1em] border-b-2 border-dotted border-current text-center font-normal leading-[1.15]">
              {text}
            </span>
          ) : text)}
      </span>
    </Fragment>
  ));
}
