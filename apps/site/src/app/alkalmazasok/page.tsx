import type { Metadata } from "next";
import Link from "next/link";
import { AppList } from "@/components/AppList";
import { appList } from "@/lib/apps";
import { getData } from "@/lib/data";

export const metadata: Metadata = {
  title: "Alkalmazások",
  description: "Nem hivatalos Kréta-alkalmazások, könyvtárak és eszközök: melyikben hány végpont szerepel, és milyen licenccel.",
};

export default function Apps() {
  return (
    <div className="wrap pb-16 pt-8">
      <h1 className="text-h1">Alkalmazások</h1>
      <p className="mt-3 max-w-[68ch]">
        Nem hivatalos projektek, amelyeknek a kódjából a végpontokat gyűjtöttük. Egyiket sem próbáltuk ki: az állapotuk a
        kiadásaikból és a leírásukból derül ki, és nem jelenti azt, hogy ma működnek.
      </p>
      <p className="mt-2">
        <Link href="/alkalmazasok/osszehasonlitas" className="inline-flex min-h-touch items-center font-bold">
          Alkalmazások összehasonlítása
        </Link>
      </p>
      <AppList apps={appList(getData())} />
    </div>
  );
}
