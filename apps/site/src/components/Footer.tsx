import Link from "next/link";

export function Footer() {
  return (
    <footer className="bg-sheet">
      <div className="wrap py-6">
        <p>Nem hivatalos oldal. Nincs kapcsolatban a KRÉTA üzemeltetőivel.</p>
        <p className="mt-2">
          Más leírások is vannak a Kréta API-ról: <Link href="/forrasok#leirasok" prefetch={false}>Források</Link>.
        </p>
        <p className="mt-2">
          Hibát találtál? <a href="https://github.com/CsPS0/kreta-docs/issues" rel="noreferrer">Nyiss hibajegyet</a>.
        </p>
        <ul className="mt-3 flex flex-wrap gap-x-6">
          <li><Link href="/adatvedelem" prefetch={false} className="inline-flex min-h-touch items-center">Adatvédelem</Link></li>
          <li><Link href="/jogi-tudnivalok" prefetch={false} className="inline-flex min-h-touch items-center">Jogi tudnivalók</Link></li>
        </ul>
      </div>
    </footer>
  );
}
