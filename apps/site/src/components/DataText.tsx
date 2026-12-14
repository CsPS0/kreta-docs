import { withBreaks } from "./CodeName";

/** A sentence from the data. What stands between backticks is code; everything else is plain text. */
export function DataText({ text }: { text: string }) {
  return text.split(/`([^`]+)`/).map((part, i) =>
    i % 2 === 0 ? part : (
      <code key={i} className="rounded-label box-decoration-clone bg-sheet px-1 font-mono text-[.94em]">{withBreaks(part)}</code>
    ));
}
