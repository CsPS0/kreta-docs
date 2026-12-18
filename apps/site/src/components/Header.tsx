import Link from "next/link";
import { SITE_NAME, type Page } from "@/lib/pages";
import { MobileMenu } from "./MobileMenu";
import { PageLinks } from "./PageLinks";
import { ThemeToggle } from "./ThemeToggle";

export function Header({ pages }: { pages: readonly Page[] }) {
  return (
    <header className="wrap relative flex min-h-16 flex-wrap items-center gap-x-4 py-2 sm:gap-x-7">
      <Link href="/" className="inline-flex min-h-touch items-center text-h3 font-bold text-inherit no-underline">
        {SITE_NAME}
      </Link>
      <div className="ml-auto flex max-sm:hidden">
        <ThemeToggle />
      </div>
      <MobileMenu pages={pages} />
      <PageLinks pages={pages} label="Fő menü" className="order-last basis-full max-sm:hidden" />
    </header>
  );
}
