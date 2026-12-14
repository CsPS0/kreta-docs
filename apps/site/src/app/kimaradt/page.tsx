import type { Metadata } from "next";
import Link from "next/link";
import { AddressText } from "@/components/AddressText";
import { getData } from "@/lib/data";

export const metadata: Metadata = {
  title: "Kimaradt címek",
  description: "Címek, amelyek szerepelnek a projektek kódjában, de nem végpontok, és az, hogy melyik miért maradt ki.",
};

export default function LeftOut() {
  const { leftOut } = getData();
  return (
    <div className="wrap pb-16 pt-8">
      <h1 className="text-h1">Kimaradt címek</h1>
      <div className="max-w-[62ch] space-y-3 pt-3">
        <p>
          A végpontok listája úgy készült, hogy a nyilvános projektek kódjából és a leírásokból kigyűjtöttünk minden
          Kréta-címnek látszó szöveget, majd egyenként megnéztük, mire való. Ezekről a címekről kiderült, hogy nem
          végpontok: van köztük kép, egy másik cím eleje és olyan is, amelyet csak egy megjegyzés említ.
        </p>
        <p>
          Azért soroljuk fel őket, hogy ha valahol rájuk találsz, ne keresd hiába a listában, és lásd, hogy nem
          véletlenül hiányoznak. A listában maradt címek a <Link href="/vegpontok">Végpontok</Link> oldalon vannak, a
          felhasznált projektek és leírások a <Link href="/forrasok">Források</Link> oldalon.
        </p>
      </div>
      <h2 className="mt-10">A kihagyott címek és az okuk ({leftOut.length})</h2>
      <dl className="mt-4 border-t border-line">
        {leftOut.map(({ path, reason }) => (
          <div key={path} className="border-b border-line py-3.5">
            <dt className="font-mono font-bold"><AddressText address={path.replace("{school}", "{iskola}.e-kreta.hu")} /></dt>
            <dd className="mt-1 max-w-[68ch]">{reason}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
