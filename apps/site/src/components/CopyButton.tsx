"use client";

import { useEffect, useState, type ReactNode } from "react";

type Props = {
  text: string;
  label: string;
  /** What to do by hand when the browser does not allow copying. */
  instead: ReactNode;
  /** On the board it is a piece of chalk, on paper only an outline. */
  on: "board" | "paper";
};

const LOOK = {
  board: "bg-chalk px-4 text-mark-ink hover:bg-white",
  paper: "border-[1.5px] border-link px-3 text-link hover:bg-sheet",
};

export function CopyButton({ text, label, instead, on }: Props) {
  const [result, setResult] = useState<"copied" | "failed">();

  useEffect(() => {
    if (result !== "copied") return;
    const timer = setTimeout(() => setResult(undefined), 2000);
    return () => clearTimeout(timer);
  }, [result]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }

  return (
    <div className="needs-script">
      <button type="button" onClick={copy} className={`min-h-touch rounded-control font-bold ${LOOK[on]}`}>
        {label}
      </button>
      <span role="status" className="ml-3">
        {result === "copied" && "Másolva"}
        {result === "failed" && <>Nem sikerült a másolás. {instead}</>}
      </span>
    </div>
  );
}
