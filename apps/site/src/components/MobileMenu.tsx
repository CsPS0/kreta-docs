"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { Page } from "@/lib/pages";
import { PageLink } from "./PageLink";
import { ThemeToggle } from "./ThemeToggle";

/** The menu on phones: a button that opens every page as a list. It works without scripts too. */
export function MobileMenu({ pages }: { pages: readonly Page[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  // the header stays when a link is followed, so the open list is closed by hand
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path]);
  if (pages.length === 0) return null;
  return (
    <details ref={ref} className="ml-auto sm:hidden">
      <summary className="inline-flex min-h-touch cursor-pointer list-none items-center rounded-control border border-line px-3.5 hover:border-ink [&::-webkit-details-marker]:hidden">
        Menü
      </summary>
      <div className="absolute inset-x-0 top-full z-20 border-y border-line bg-paper shadow-[0_8px_16px_rgb(0_0_0/0.15)]">
        <nav aria-label="Fő menü" className="wrap">
          <ul>
            {pages.map((page) => (
              <li key={page.href} className="border-b border-line">
                <PageLink {...page} />
              </li>
            ))}
          </ul>
        </nav>
        <div className="wrap flex py-3">
          <ThemeToggle />
        </div>
      </div>
    </details>
  );
}
