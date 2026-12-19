import type { Why } from "@kreta-docs/schema";
import { DataText } from "./DataText";

/** Stands in the data where no source gives a reason. It is nobody's reading, so it has no label. */
const UNKNOWN = "Nem ismert, mire használják.";

/** A reason, and whose it is: the author's, with a link to where it stands, or our own reading of the code. */
export function WhyText({ why }: { why: Why }) {
  if (why.text === UNKNOWN) return <p>{UNKNOWN}</p>;
  const whose = why.origin === "author" ? "A szerző szerint" : "Az oldal következtetése";
  return (
    <p>
      <strong>{why.link ? <a href={why.link} rel="noreferrer">{whose}</a> : whose}:</strong> <DataText text={why.text} />
    </p>
  );
}
