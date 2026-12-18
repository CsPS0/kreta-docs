import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Jogi tudnivalók",
  description: "Kihez tartozik az oldal, mennyire lehet rá hagyatkozni, és milyen licenc alatt áll.",
};

export default function Legal() {
  return (
    <div className="wrap pb-16 pt-8">
      <h1 className="text-h1">Jogi tudnivalók</h1>
      <div className="max-w-[62ch] space-y-3 pt-3">
        <h2 className="pt-3">Nem hivatalos oldal</h2>
        <p>
          Az oldal független leírás. Nincs kapcsolatban a Kréta fejlesztőjével, az Educational Development
          Informatikai Zrt.-vel (korábban eKRÉTA Informatikai Zrt.), sem az iskolákkal vagy a fenntartóikkal. A KRÉTA
          név a jogosultjáé; az oldal csak a rendszer megnevezésére használja.
        </p>
        <p>
          Az oldalt magánszemély tartja fenn; a nevét a GitHub-fiókján kívül nem adja meg. Elérni a nyilvános
          hibajegyeken át lehet, ezért abba ne írj személyes adatot.
        </p>

        <h2 className="pt-6">Mennyire lehet rá hagyatkozni</h2>
        <p>
          A leírás nyilvános projektek kódjából és mások leírásaiból készült, nem hivatalos dokumentációból. Hibás
          vagy elavult is lehet; hogy egy adat mennyire biztos, azt a <Link href="/forrasok" prefetch={false}>Források</Link> oldal
          írja le. Az oldal és a programok úgy, ahogy vannak, garancia nélkül használhatók.
        </p>
        <p>
          A Kréta használatára a saját feltételei vonatkoznak. Csak a saját fiókodat és a saját adataidat használd, és
          az <Link href="/szabalyok" prefetch={false}>Fejlesztői útmutató</Link> oldalon leírtakat tartsd be.
        </p>

        <h2 className="pt-6">Licenc</h2>
        <p>
          Az oldal kódja és adatai az <a href="https://github.com/CsPS0/kreta-docs/blob/main/LICENSE" rel="noreferrer">MIT
          licenc</a> alatt állnak. A hivatkozott projektek és leírások a saját licencük alá tartoznak; a Források
          oldal mindegyiknél megnevezi.
        </p>

        <h2 className="pt-6">Ha valami sérti a jogodat</h2>
        <p>
          Nyiss <a href="https://github.com/CsPS0/kreta-docs/issues" rel="noreferrer">hibajegyet</a>, és írd le, melyik
          tartalomról van szó. Az oldal ellenőrzés után kijavítja vagy törli.
        </p>
      </div>
    </div>
  );
}
