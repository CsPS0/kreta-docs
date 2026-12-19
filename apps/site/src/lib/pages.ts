/** The name of the site, the same as the repository's. */
export const SITE_NAME = "kreta-docs";

export type Page = { href: `/${string}`; label: string };

/**
 * The menu in the header. A page is added here by the task that builds it, in this order:
 * Végpontok, Történet, Alkalmazások, Bejelentkezés, Gyakorlószerver, Fejlesztői útmutató, Források.
 * A page below another (Saját fiók under Gyakorlószerver) is reached from that page, and marks it in the menu.
 */
export const PAGES: readonly Page[] = [
  { href: "/vegpontok", label: "Végpontok" },
  { href: "/tortenet", label: "Történet" },
  { href: "/alkalmazasok", label: "Alkalmazások" },
  { href: "/bejelentkezes", label: "Bejelentkezés" },
  { href: "/gyakorloszerver", label: "Gyakorlószerver" },
  { href: "/szabalyok", label: "Fejlesztői útmutató" },
  { href: "/forrasok", label: "Források" },
];
