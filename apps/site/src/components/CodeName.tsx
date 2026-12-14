import { Fragment } from "react";

/** A field, parameter or file name. In a narrow column it wraps after a separator or before a capital letter. */
export function CodeName({ name }: { name: string }) {
  return (
    <span className="font-mono text-small">
      {name.split(/(?<=[._/-])|(?<=\p{Ll})(?=\p{Lu})/u).map((part, i) => (
        <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>
      ))}
    </span>
  );
}
