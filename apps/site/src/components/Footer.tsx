import Link from "next/link";
import type { Page } from "@/lib/pages";
import { PageLinks } from "./PageLinks";

export function Footer({ pages }: { pages: readonly Page[] }) {
  return (
    <footer className="bg-sheet">
      <div className="wrap py-6">
        <PageLinks pages={pages} label="Oldalak" className="mb-3" />
        <p>Nem hivatalos oldal. Nincs kapcsolatban a KRÉTA üzemeltetőivel.</p>
        <p className="mt-2">
          Más leírások is vannak a Kréta API-ról: <Link href="/forrasok#leirasok" prefetch={false}>Források</Link>.
        </p>
        <p className="mt-2">
          Hibát találtál? <a href="https://github.com/CsPS0/kreta-docs/issues" rel="noreferrer">Nyiss hibajegyet</a>.
        </p>
      </div>
    </footer>
  );
}
