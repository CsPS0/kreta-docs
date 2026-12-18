import Link from "next/link";
import { SITE_NAME, type Page } from "@/lib/pages";
import { PageLinks } from "./PageLinks";
import { ThemeToggle } from "./ThemeToggle";

export function Header({ pages }: { pages: readonly Page[] }) {
  return (
    <header className="wrap flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 sm:gap-x-7">
      <Link href="/" className="inline-flex min-h-touch items-center text-h3 font-bold text-inherit no-underline">
        {SITE_NAME}
      </Link>
      <PageLinks pages={pages} label="Fő menü" className="order-last min-w-0 basis-full max-sm:[&>ul]:flex-nowrap max-sm:[&>ul]:overflow-x-auto max-sm:[&>ul]:whitespace-nowrap" />
      <ThemeToggle />
    </header>
  );
}
