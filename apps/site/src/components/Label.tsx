import type { ReactNode } from "react";
import type { App, Confidence, HistoryEvent, Method, Operation, Usage } from "@kreta-docs/schema";

type Props =
  | { kind: "method"; value: Method }
  | { kind: "effect"; value: Operation["effect"] }
  | { kind: "confidence"; value: Confidence }
  | { kind: "state"; value: Usage["state"] }
  /** Only an address that nobody has seen in full is labelled. */
  | { kind: "address"; value: "assumed" }
  | { kind: "app-kind"; value: App["kind"] }
  /** Always next to the app's statusReason: nobody has tried the apps. */
  | { kind: "status"; value: App["status"] }
  | { kind: "history"; value: HistoryEvent["kind"] }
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
  unknown: { text: "hatása nem ismert", mark: <Round className="border-dashed" /> },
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
  unchecked: { text: "még nincs átnézve", mark: <Round className="border-dashed" /> },
};

const ASSUMED: Look = { text: "feltételezett cím", tone: "font-bold text-ink" };

const APP_KIND: Record<App["kind"], Look> = {
  app: { text: "alkalmazás" },
  library: { text: "könyvtár" },
  tool: { text: "eszköz" },
  docs: { text: "leírás" },
};

const STATUS: Record<App["status"], Look> = {
  working: { text: "friss kiadása van" },
  retired: { text: "valószínűleg már nem működik" },
  unknown: { text: "nem ismert, működik-e" },
};

/** A piece of chalk's round end, the two slashes of an address, a phone. */
const HISTORY: Record<HistoryEvent["kind"], Look> = {
  kreta: { text: "Kréta", mark: <span className="size-[13px] rounded-full bg-current" /> },
  api: { text: "API", mark: [0, 1].map((i) => <span key={i} className="h-[15px] w-[3.5px] -skew-x-[20deg] bg-current" />) },
  app: { text: "Alkalmazás", mark: <span className="h-[17px] w-[11px] rounded-[3px] border-2 border-b-[4px] border-current" /> },
};

/** The same kinds where they stand for all their entries, as in a filter. */
export const HISTORY_TOPICS: Record<HistoryEvent["kind"], string> = { kreta: "Kréta", api: "API", app: "Alkalmazások" };

const NOT_REVIEWED: Look = { text: "ember még nem nézte át, hibás lehet", tone: "text-soft" };

function lookOf(props: Exclude<Props, { kind: "method" }>): Look {
  switch (props.kind) {
    case "effect": return EFFECT[props.value];
    case "confidence": return CONFIDENCE[props.value];
    case "state": return STATE[props.value];
    case "address": return ASSUMED;
    case "app-kind": return APP_KIND[props.value];
    case "status": return STATUS[props.value];
    case "history": return HISTORY[props.value];
    case "review": return NOT_REVIEWED;
  }
}

/** The words of a label alone, for places that hold only text, such as an <option>. */
export const wordsOf = (props: Exclude<Props, { kind: "method" }>): string => lookOf(props).text;

/** The drawn mark of a label alone, where its words stand somewhere else. */
export const Mark = (props: Exclude<Props, { kind: "method" }>) => (
  <span aria-hidden="true" className="inline-flex flex-none gap-0.5 px-[3px]">{lookOf(props).mark}</span>
);

/** The words for values from the data, as small labels. Group names are in lib/groups.ts. */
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
