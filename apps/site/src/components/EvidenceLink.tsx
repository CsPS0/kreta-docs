import type { App, Evidence } from "@kreta-docs/schema";
import { huDate } from "@/lib/dates";
import { evidenceUrl } from "@/lib/repo-link";
import { CodeName } from "./CodeName";

/** Leads to the line of code, or to the page, where the use of an endpoint can be seen. `names` has the files' short names. */
export function EvidenceLink({ app, evidence, names }: { app: App; evidence: Evidence; names: ReadonlyMap<string, string> }) {
  const [title, text] = "url" in evidence
    ? [evidence.url, `leírás, olvasva: ${huDate(evidence.readOn)}`]
    : [`${evidence.file}, ${evidence.line}. sor`, <CodeName key="" name={`${names.get(evidence.file) ?? evidence.file}:${evidence.line}`} />];
  return (
    <a href={evidenceUrl(app, evidence)} rel="noreferrer" title={title} className="max-sm:inline-flex max-sm:min-h-touch max-sm:items-center">
      {text}
    </a>
  );
}
