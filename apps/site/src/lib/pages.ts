/** Working title: the name may still change, so it is written only here. */
export const SITE_NAME = "Kréta végpontok";

export type Page = { href: `/${string}`; label: string };

/**
 * The menu, used by the header and the footer. A page is added here by the task that builds it, in this order:
 * Végpontok, Történet, Alkalmazások, Bejelentkezés, Gyakorlószerver, Saját fiók, Szabályok, Források.
 */
export const PAGES: readonly Page[] = [
  { href: "/vegpontok", label: "Végpontok" },
  { href: "/tortenet", label: "Történet" },
  { href: "/alkalmazasok", label: "Alkalmazások" },
  { href: "/bejelentkezes", label: "Bejelentkezés" },
  { href: "/gyakorloszerver", label: "Gyakorlószerver" },
  { href: "/sajat-fiok", label: "Saját fiók" },
  { href: "/szabalyok", label: "Szabályok" },
  { href: "/forrasok", label: "Források" },
];
