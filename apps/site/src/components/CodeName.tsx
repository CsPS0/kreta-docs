import { Fragment, type ReactNode } from "react";

/** Code that wraps, where it has to, after a separator or before a capital letter. */
export const withBreaks = (code: string): ReactNode =>
  code.split(/(?<=[._/-])|(?<=\p{Ll})(?=\p{Lu})/u).map((part, i) => (
    <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>
  ));

/** A field, parameter or file name. */
export const CodeName = ({ name }: { name: string }) => <span className="font-mono text-small">{withBreaks(name)}</span>;
