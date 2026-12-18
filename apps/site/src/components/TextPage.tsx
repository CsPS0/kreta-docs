import Link from "next/link";
import type { ReactNode } from "react";

export type Section = { id: string; title: string; body: ReactNode };

/** Spacing and line length of running text, in one place. Tables and lists of addresses may be wider. */
const PROSE = [
  "[&_p]:mt-3 [&_p]:max-w-[62ch] [&_h3]:mt-7",
  "[&_ol]:mt-3 [&_ol]:max-w-[62ch] [&_ol]:list-decimal [&_ol]:space-y-3 [&_ol]:pl-6",
  "[&_ul]:mt-3 [&_ul]:max-w-[62ch] [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6",
].join(" ");

/** A page of running text: a title, a lead, and sections that a list at the side leads to. */
export function TextPage({ title, lead, sections, up }: {
  title: string;
  lead: ReactNode;
  sections: readonly Section[];
  /** The page this one is under. */
  up?: { href: string; label: string };
}) {
  return (
    <div className="wrap pb-16 pt-8">
      {up && <p><Link href={up.href} className="inline-flex min-h-touch items-center">{up.label}</Link></p>}
      <h1 className="text-h1">{title}</h1>
      <div className={PROSE}>{lead}</div>
      <div className="mt-8 grid grid-cols-1 items-start gap-x-10 gap-y-2 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Ezen az oldalon" className="lg:sticky lg:top-[calc(var(--header)+1rem)] lg:mt-10">
          <ul>
            {sections.map(({ id, title }) => (
              <li key={id}>
                <a href={`#${id}`} className="flex min-h-touch items-center py-1 lg:min-h-9">{title}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          {sections.map(({ id, title, body }) => (
            <section key={id} aria-labelledby={id} className={`mt-10 ${PROSE}`}>
              <h2 id={id} className="scroll-mt-4">{title}</h2>
              {body}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
