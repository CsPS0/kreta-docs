import Link from "next/link";
import type { Page } from "@/lib/pages";

/** A menu of the pages that exist, or nothing at all while there are none. */
export function PageLinks({ pages, label, className }: { pages: readonly Page[]; label: string; className?: string }) {
  if (pages.length === 0) return null;
  return (
    <nav aria-label={label} className={className}>
      <ul className="flex flex-wrap gap-x-4 sm:gap-x-7">
        {pages.map(({ href, label }) => (
          <li key={href}>
            <Link href={href} className="inline-flex min-h-touch items-center text-inherit no-underline hover:underline">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
