import type { Why } from "@kreta-docs/schema";
import { DataText } from "./DataText";

/** A reason, and whose it is: the author's, with a link to where it stands, or our own reading of the code. */
export function WhyText({ why }: { why: Why }) {
  const whose = why.origin === "author" ? "A szerző szerint" : "A mi olvasatunk";
  return (
    <p>
      <strong>{why.link ? <a href={why.link} rel="noreferrer">{whose}</a> : whose}:</strong> <DataText text={why.text} />
    </p>
  );
}
