import type { AnswerFinding } from "@kreta-docs/schema";

// "empty": an empty list, which matches any description, so it proves nothing about the fields
export type Outcome = "match" | "differs" | "empty" | "not-checked" | "skipped";
export type ReportFinding = { path: string; kind: string; expected?: string };
export type Result = { endpoint: string; method: "GET"; status: number | null; outcome: Outcome; reason?: string; findings: ReportFinding[] };
export type Report = { tool: "kreta-docs real:check"; day: string; results: Result[] };

// at least two words, like UjMezo or cimzettKod: a single word could be a surname, a letter-led id is not shown
const FIELD_NAME = /^(?=.{1,40}$)(?:[A-Z][a-z0-9]+|[a-z][a-z0-9]*)(?:[A-Z][a-z0-9]*)+$/;
const MANY = 5;
const noPositions = (path: string) => path.replace(/\[\d+\]/g, "[]");

/**
 * Makes findings safe to share: no list positions (they tell how many items there are), no key that does not look
 * like a field name, and one line for an object with many unknown keys (a dictionary keyed by identifiers).
 */
export function cleanFindings(findings: AnswerFinding[]): ReportFinding[] {
  const out: ReportFinding[] = [];
  const extras = new Map<string, string[]>();
  for (const f of findings) {
    if (f.kind === "extra" && f.field !== undefined) {
      const parent = f.path.slice(0, f.path.length - f.field.length - 1);
      extras.set(parent, [...(extras.get(parent) ?? []), f.field]);
    } else {
      out.push(f.expected === undefined ? { path: noPositions(f.path), kind: f.kind } : { path: noPositions(f.path), kind: f.kind, expected: f.expected });
    }
  }
  // first per object (a dictionary), then per place in the answer (one odd key on each of many list items)
  const many = `{${MANY}+ ismeretlen kulcs}`;
  const shown = new Map<string, Set<string>>();
  for (const [parent, fields] of extras) {
    const at = shown.get(noPositions(parent)) ?? new Set<string>();
    shown.set(noPositions(parent), at);
    if (fields.length > MANY) at.add(many);
    else for (const field of fields) at.add(FIELD_NAME.test(field) ? field : "{kulcs}");
  }
  for (const [at, keys] of shown) {
    const names = [...keys].filter((k) => k !== many);
    if (names.length > MANY) out.push({ path: `${at}.${many}`, kind: "extra" });
    else for (const key of keys) out.push({ path: `${at}.${key}`, kind: "extra" });
  }
  const seen = new Set<string>();
  return out
    .filter((f) => !seen.has(JSON.stringify(f)) && seen.add(JSON.stringify(f)))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.kind < b.kind ? -1 : 1));
}

export const toReport = (results: Result[], day: string): Report => ({ tool: "kreta-docs real:check", day, results });

export function summary(results: Result[]): string {
  const count = (o: Outcome) => results.filter((r) => r.outcome === o).length;
  return `Egyezik: ${count("match")}, eltér: ${count("differs")}, üres lista: ${count("empty")}, nem ellenőrizhető: ${count("not-checked")}, kihagyva: ${count("skipped")}.`;
}
