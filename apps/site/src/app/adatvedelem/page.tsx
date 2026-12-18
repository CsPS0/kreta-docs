import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Adatvédelem",
  description: "Milyen adat keletkezik, amikor az oldalt vagy a letölthető programokat használod, és kihez kerül.",
};

const VERCEL_PRIVACY = "https://vercel.com/legal/privacy-policy";
const GITHUB_PRIVACY = "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement";

export default function Privacy() {
  return (
    <div className="wrap pb-16 pt-8">
      <h1 className="text-h1">Adatvédelem</h1>
      <div className="max-w-[62ch] space-y-3 pt-3">
        <p className="text-lead">
          Az oldal nem gyűjt személyes adatot. Nincs rajta fiók, bejelentkezés, űrlap, hirdetés, látogatottsági
          statisztika, követés és süti, és nem kér le adatot a Krétától.
        </p>

        <h2 className="pt-6">Mit tárol a böngésződ</h2>
        <p>
          Ha átváltod a témát, a választásod (világos vagy sötét) a böngésző helyi tárolójában marad,
          a <code>theme</code> kulcs alatt. Innen nem kerül el sehová, és a böngésző beállításaiban törölheted. Ha
          nem váltasz témát, az oldal semmit nem tárol.
        </p>

        <h2 className="pt-6">Ki látja, hogy megnyitod az oldalt</h2>
        <p>
          Az oldal minden fájlja, a betűtípusokat is beleértve, a saját címéről töltődik be; más szolgáltatót nem hív
          meg. Az oldalt a Vercel szolgálja ki. Ahhoz, hogy válaszolni tudjon, a Vercel látja az IP-címedet, a
          böngésződ adatait és a kért címet, és ezeket a <a href={VERCEL_PRIVACY} rel="noreferrer">saját adatvédelmi
          tájékoztatója</a> szerint kezeli.
        </p>

        <h2 className="pt-6">Külső oldalak</h2>
        <p>
          Az oldal sok külső oldalra hivatkozik: a projektek tárolóira és weboldalaira, a leírásokra és a GitHubra.
          Ha megnyitod őket, azok adatkezelése vonatkozik rád. A letöltések és a hibajegyek a GitHubon vannak, ott
          a <a href={GITHUB_PRIVACY} rel="noreferrer">GitHub adatvédelmi nyilatkozata</a> érvényes. A hibajegyek
          nyilvánosak: ne írj bele jelszót, tokent vagy a Krétából származó adatot.
        </p>

        <h2 className="pt-6">A letölthető programok</h2>
        <p>
          A <Link href="/gyakorloszerver" prefetch={false}>gyakorlószerver</Link> a saját gépeden fut, kitalált
          adatokkal, és nem küld semmit máshová.
        </p>
        <p>
          A <Link href="/sajat-fiok" prefetch={false}>saját fiókhoz</Link> való program is a gépeden fut. A Krétához
          közvetlenül onnan kapcsolódik, a tokeneket csak a memóriában tartja, és kilépéskor visszavonja őket. Az
          ellenőrzés egy jelentésfájlt ír a gépedre; ebben nincs érték, név, azonosító vagy iskolakód, és csak te
          döntöd el, megosztod-e.
        </p>

        <h2 className="pt-6">Kérdés</h2>
        <p>
          Adatvédelmi kérdéssel <a href="https://github.com/CsPS0/kreta-docs/issues" rel="noreferrer">hibajegyben</a> lehet
          fordulni az oldalhoz.
        </p>
      </div>
    </div>
  );
}
