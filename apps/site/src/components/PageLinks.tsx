import type { Page } from "@/lib/pages";
import { PageLink } from "./PageLink";

/** A menu of the pages that exist, or nothing at all while there are none. */
export function PageLinks({ pages, label, className }: { pages: readonly Page[]; label: string; className?: string }) {
  if (pages.length === 0) return null;
  return (
    <nav aria-label={label} className={className}>
      <ul className="flex flex-wrap gap-x-4 sm:gap-x-7">
        {pages.map((page) => <li key={page.href}><PageLink {...page} /></li>)}
      </ul>
    </nav>
  );
}
