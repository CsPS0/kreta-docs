import Link from "next/link";
import { SITE_NAME, type Page } from "@/lib/pages";
import { MobileMenu } from "./MobileMenu";
import { PageLinks } from "./PageLinks";

/** One row that stays at the top while the page scrolls; its height is --header in globals.css. The full menu fits from 70rem. */
export function Header({ pages }: { pages: readonly Page[] }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper">
      <div className="wrap relative flex min-h-16 flex-wrap items-center gap-x-4 py-2 sm:gap-x-7">
        <Link href="/" className="inline-flex min-h-touch items-center text-h3 font-bold text-inherit no-underline">
          {SITE_NAME}
        </Link>
        <MobileMenu pages={pages} />
        <PageLinks
          pages={pages}
          label="Fő menü"
          className="ml-auto max-[70rem]:hidden"
        />
      </div>
    </header>
  );
}
