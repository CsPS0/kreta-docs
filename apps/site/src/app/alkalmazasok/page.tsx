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
        Nem hivatalos projektek, amelyeknek a kódjából a végpontok listája készült. Egyik sincs kipróbálva: az állapotuk a
        kiadásaikon és a leírásukon alapul, nem azon, hogy ma működnek-e. A „friss kiadása van” azt jelenti, hogy 2026-ban jelent meg kiadása, és semmi
        sem utal arra, hogy ne működne.
      </p>
      <p className="mt-2 max-w-[68ch]">
        Ha egy projektnél nincs licenc megadva, a kódját csak a szerző engedélyével használhatod fel.
      </p>
      <p className="mt-2 max-w-[68ch]">
        Az oldal egyik alkalmazást sem ajánlja; a hivatalos alkalmazást a Kréta fejlesztője adja ki. Egy nem hivatalos alkalmazás a te Kréta-fiókoddal lép be, és látja az adataidat. Ez az oldal nem tudja
        megmondani, megbízható-e egy projekt, és azt sem, mi történik a fiókkal, ha a Kréta letiltja. Mielőtt
        használnál vagy írnál egyet, olvasd el: <Link href="/szabalyok#valodi-fiok">Mielőtt valódi fiókkal kipróbálod</Link>.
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
