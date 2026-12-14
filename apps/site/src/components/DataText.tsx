import { withBreaks } from "./CodeName";

/** A sentence from the data. What stands between backticks is code; everything else is plain text. */
export function DataText({ text, on = "paper" }: { text: string; on?: "paper" | "board" }) {
  return text.split(/`([^`]+)`/).map((part, i) =>
    i % 2 === 0 ? part : (
      <code key={i} className={`rounded-label box-decoration-clone px-1 font-mono text-[.94em] ${on === "board" ? "bg-board-well" : "bg-sheet"}`}>
        {withBreaks(part)}
      </code>
    ));
}
