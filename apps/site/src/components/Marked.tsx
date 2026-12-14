import { Fragment } from "react";
import type { Range } from "@/lib/search";

type Props = {
  text: string;
  /** Where `text` starts in the string that `hits` counts in. */
  from?: number;
  /** In order, and not overlapping. */
  hits?: readonly Range[];
};

/** Text with the highlighter over what was searched for. */
export function Marked({ text, from = 0, hits = [] }: Props) {
  const inside = hits
    .map(([start, end]) => [Math.max(start - from, 0), Math.min(end - from, text.length)] as const)
    .filter(([start, end]) => start < end);
  if (inside.length === 0) return text;
  return (
    <>
      {inside.map(([start, end], i) => (
        <Fragment key={start}>
          {text.slice(inside[i - 1]?.[1] ?? 0, start)}
          <mark className="bg-mark text-mark-ink">{text.slice(start, end)}</mark>
        </Fragment>
      ))}
      {text.slice(inside.at(-1)![1])}
    </>
  );
}
