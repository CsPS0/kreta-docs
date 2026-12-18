"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { Page } from "@/lib/pages";

/** A link of the menu. It is marked on its own page and on the pages below it. */
export function PageLink({ href, label }: Page) {
  const path = usePathname() ?? "";
  const current = path === href ? "page" : path.startsWith(`${href}/`) ? "true" : undefined;
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // the header menu scrolls sideways on phones: bring the current page into view
    const list = ref.current?.closest("ul");
    if (current && ref.current && list && list.scrollWidth > list.clientWidth)
      list.scrollLeft += ref.current.getBoundingClientRect().left - list.getBoundingClientRect().left - 16;
  }, [current]);
  return (
    <Link
      ref={ref}
      href={href}
      aria-current={current}
      className="inline-flex min-h-touch items-center text-inherit no-underline hover:underline aria-[current]:underline aria-[current]:decoration-[3px] aria-[current]:underline-offset-[.4em]"
    >
      {label}
    </Link>
  );
}
