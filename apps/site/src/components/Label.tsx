import type { ReactNode } from "react";
import type { App, Confidence, Method, Operation, Usage } from "@kreta-docs/schema";

type Props =
  | { kind: "method"; value: Method }
  | { kind: "effect"; value: Operation["effect"] }
  | { kind: "confidence"; value: Confidence }
  | { kind: "state"; value: Usage["state"] }
  | { kind: "app-kind"; value: App["kind"] }
  /** Always next to the app's statusReason: nobody has tried the apps. */
  | { kind: "status"; value: App["status"] }
  /** Only an endpoint nobody has reviewed is labelled: {!e.reviewed && <Label kind="review" value={e.reviewed} />} */
  | { kind: "review"; value: false };

type Look = { text: string; mark?: ReactNode; tone?: string };

const Round = ({ className = "" }: { className?: string }) => (
  <span className={`size-[11px] rounded-full border-[1.5px] border-current ${className}`} />
);
const Square = () => <span className="size-[11px] rounded-[1px] bg-current" />;
const Sheet = () => <span className="h-[13px] w-[10px] rounded-[1px] border-[1.5px] border-t-4 border-current" />;
/** Two sources, two bars: as many are filled as there are independent sources. */
const Bars = ({ filled }: { filled: 0 | 1 | 2 }) => [0, 1].map((i) => (
  <span key={i} className={`h-3.5 w-[5px] rounded-[1px] border-[1.5px] border-current ${i < filled ? "bg-current" : ""}`} />
));

const EFFECT: Record<Operation["effect"], Look> = {
  read: { text: "olvasás", mark: <Round /> },
  write: { text: "módosítás", mark: <Square />, tone: "font-bold text-red" },
  unknown: { text: "nem ismert", mark: <Round className="border-dashed" /> },
};

const CONFIDENCE: Record<Confidence, Look> = {
  verified: { text: "ellenőrzött", mark: <Bars filled={2} /> },
  multiple: { text: "több forrás", mark: <Bars filled={2} /> },
  single: { text: "egy forrás", mark: <Bars filled={1} /> },
  old: { text: "elavult", mark: <Bars filled={0} />, tone: "text-soft line-through" },
};

const STATE: Record<Usage["state"], Look> = {
  called: { text: "hívja", mark: <Round className="bg-current" /> },
  "defined-only": { text: "benne van, de nem hívja", mark: <Round /> },
  "docs-only": { text: "csak a leírásában", mark: <Sheet /> },
  unchecked: { text: "még nem néztük meg", mark: <Round className="border-dashed" /> },
};

const APP_KIND: Record<App["kind"], Look> = {
  app: { text: "alkalmazás" },
  library: { text: "könyvtár" },
  tool: { text: "eszköz" },
  docs: { text: "leírás" },
};

const STATUS: Record<App["status"], Look> = {
  working: { text: "friss kiadása van" },
  retired: { text: "már nem működik" },
  unknown: { text: "nem tudjuk" },
};

const NOT_REVIEWED: Look = { text: "még nem ellenőrizte ember", tone: "text-soft" };

function lookOf(props: Exclude<Props, { kind: "method" }>): Look {
  switch (props.kind) {
    case "effect": return EFFECT[props.value];
    case "confidence": return CONFIDENCE[props.value];
    case "state": return STATE[props.value];
    case "app-kind": return APP_KIND[props.value];
    case "status": return STATUS[props.value];
    case "review": return NOT_REVIEWED;
  }
}

/** The words of a label alone, for places that hold only text, such as an <option>. */
export const wordsOf = (props: Exclude<Props, { kind: "method" }>): string => lookOf(props).text;

/** The drawn mark of a label alone, where its words stand somewhere else. */
export const Mark = (props: Exclude<Props, { kind: "method" }>) => (
  <span aria-hidden="true" className="inline-flex flex-none gap-0.5">{lookOf(props).mark}</span>
);

/** The only place where values from the data become Hungarian words. Group names are in lib/groups.ts. */
export function Label(props: Props) {
  if (props.kind === "method") return <MethodBox method={props.value} />;
  const { text, mark, tone = "" } = lookOf(props);
  return (
    <span className={`inline-flex items-center gap-[.45rem] text-small ${tone}`}>
      {mark && <Mark {...props} />}
      {text}
    </span>
  );
}

function MethodBox({ method }: { method: Method }) {
  const box = "inline-block min-w-[4.1rem] rounded-label border-[1.5px] border-current px-[.4rem] py-[.3rem] text-center font-mono text-label";
  if (method !== "unknown") return <span className={`${box} font-bold`}>{method}</span>;
  return (
    <span className={`${box} border-dashed text-soft`} title="A módszer nem ismert">
      <span aria-hidden="true">?</span>
      <span className="sr-only">módszer nem ismert</span>
    </span>
  );
}
