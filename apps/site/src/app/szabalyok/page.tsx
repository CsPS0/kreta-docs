import type { Metadata } from "next";
import { CodeSource } from "@/components/CodeSource";
import { EndpointLink } from "@/components/EndpointLink";
import { type Section, TextPage } from "@/components/TextPage";
import { CODE_REFS } from "@/lib/code-refs";

export const metadata: Metadata = {
  title: "Fejlesztői útmutató",
  description: "Hogyan számol átlagot és mulasztást a Pala a Kréta adataiból, és mire kell figyelni a válaszok olvasásakor.",
};

const GRADES = <EndpointLink id="mobile/sajat-ertekelesek" path="Ertekelesek" />;
const HOMEWORK = <EndpointLink id="mobile/sajat-hazifeladatok" path="HaziFeladatok" />;
const ABSENCES = <EndpointLink id="mobile/sajat-mulasztasok" path="Mulasztasok" />;

const SECTIONS: Section[] = [
  {
    id: "valodi-fiok",
    title: "Mielőtt valódi fiókkal kipróbálod",
    body: (
      <>
        <p>
          Ez nem hivatalos leírás, és nem ad engedélyt a Kréta használatára. Csak a saját fiókoddal próbálkozz, vagy
          olyannal, amelynek a tulajdonosa ezt kérte. Ne kérj le olyan adatot, amelyhez a felhasználónak nincs joga, ne
          kerüld meg a védelmi lépéseket, és ne küldj fölöslegesen sok kérést.
        </p>
        <p>
          A jegyek, a mulasztások és az üzenetek személyes adatok, gyakran kiskorúaké: csak azt tárold, ami kell, a
          felhasználó eszközén, és ne tedd hibajegybe vagy tesztfájlba. Hogy a te projektedre milyen jogi szabályok
          vonatkoznak, azt ez az oldal nem tudja megmondani.
        </p>
      </>
    ),
  },
  {
    id: "valaszok",
    title: "Mire figyelj a válaszok olvasásakor",
    body: (
      <>
        <h3>Az időpontok UTC szerint jönnek</h3>
        <p>
          Váltsd át őket helyi időre, mielőtt megjeleníted vagy napokra bontod. Ami magyar idő szerint éjfélkor kezdődik, az UTC
          szerint még az előző nap, ezért átváltás nélkül rossz naphoz kerülhet.
        </p>
        <h3>Lehet olyan paraméter, amely nélkül hiba jön</h3>
        <p>
          A {HOMEWORK} például a Pala leírása szerint 500-as, a Saját Kréta API megjegyzése szerint 400-as vagy 500-as hibát ad, ha hiányzik a <code>datumTol</code>. A Pala ezért mindig küldi, és
          ha nincs más megadva, az utolsó 30 napot kéri.
        </p>
        <h3>Egy mező típusa változhat</h3>
        <p>
          Ugyanaz a mező, például a <code>Tantargy</code>, nem mindig ugyanolyan alakban érkezik, és hiányozhat is.
          Ellenőrizd a típusát, mielőtt használod, és egy váratlan érték ne állítsa meg az egész lista beolvasását.
        </p>
        <h3>Néhány mezőnév, amelyet könnyű eltéveszteni</h3>
        <ul>
          <li><code>SulySzazalekErteke</code>: a jegy súlya, százalékban.</li>
          <li><code>KesesPercben</code>: a késés hossza, percben.</li>
          <li>
            <code>IgazolasAllapota</code>: a mulasztás állapota. Három ismert
            értéke <code>Igazolt</code>, <code>Igazolatlan</code> és <code>Igazolando</code>.
          </li>
          <li>
            <code>Tipus</code>: két neve van. A <code>Leiras</code> az olvasható név, a <code>Nev</code> a belső kód,
            például <code>felevi_jegy_ertekeles</code>. A felhasználónak az elsőt mutasd.
          </li>
        </ul>
        <CodeSource refs={CODE_REFS.answers} />
      </>
    ),
  },
  {
    id: "atlag",
    title: "Átlagszámítás",
    body: (
      <>
        <p>
          A jegyeket az {GRADES} végpont adja. Az átlaghoz először azt kell eldönteni, melyik bejegyzés számít bele,
          mert ugyanitt jön a félévi jegy, a szöveges és a százalékos értékelés is.
        </p>
        <h3>Melyik jegy számít</h3>
        <p>Az, amelyikre mindhárom igaz:</p>
        <ul>
          <li>osztályzat, vagyis 1 és 5 közötti számjegy;</li>
          <li>nem félévi, év végi, negyedéves vagy osztályozóvizsgán szerzett jegy;</li>
          <li>a súlya nagyobb nullánál. Ha nincs megadva súly, az 100%.</li>
        </ul>
        <h3>A 4% nem négyes</h3>
        <p>
          Hogy valami osztályzat-e, azt az <code>ErtekFajta.Nev</code> mondja
          meg: <code>Osztalyzat</code>, <code>Szazalekos</code> vagy <code>Szoveges</code>. Ne a számból következtess.
          Egy 4%-os dolgozatnál a <code>SzamErtek</code> értéke 4, ezt könnyű jegynek nézni.
        </p>
        <p>
          Ha az <code>ErtekFajta</code> hiányzik, a Pala százaléknak veszi azt, aminek a szövege % jellel végződik,
          vagy amelynek a száma nagyobb ötnél.
        </p>
        <h3>A két átlag</h3>
        <ul>
          <li>
            Tantárgyi átlag: a beszámított jegyek súlyozott átlaga. Egy 5-ös 200%-kal és egy 3-as 100%-kal
            (5 × 200 + 3 × 100) / 300 = 4,33.
          </li>
          <li>
            Tanulmányi átlag: a tantárgyi átlagok egyszerű átlaga, ahogy a bizonyítványban. Amelyik tantárgyból nincs
            beszámított jegy, az kimarad.
          </li>
        </ul>
        <CodeSource refs={CODE_REFS.rules} />
      </>
    ),
  },
  {
    id: "mulasztas",
    title: "Mulasztások",
    body: (
      <>
        <p>A mulasztásokat és a késéseket együtt adja a {ABSENCES} végpont. Egy bejegyzés egy tanórát jelent.</p>
        <h3>Késés vagy hiányzás</h3>
        <p>
          Késés az, amelynél a <code>KesesPercben</code> nagyobb nullánál, vagy amelynek a típusa „késés”. A késést a Pala nem
          számolja bele a 250 órás keretbe (a mulasztott órák jogszabályban megadott határába), a perceit külön adja össze. Azt, hogy a késések perceiből mikor lesz
          hiányzott óra, nem számolja ki.
        </p>
        <h3>Igazolt, igazolatlan, nyitott</h3>
        <p>
          Igazolt csak az <code>Igazolt</code>, igazolatlan csak az <code>Igazolatlan</code> állapot. Minden más, az{" "}
          <code>Igazolando</code> és az ismeretlen érték is, még nyitott: a Pala „igazolandó” felirattal mutatja. Így
          egy új vagy hiányzó érték nem jelenik meg tévesen igazolatlan óraként.
        </p>
        <CodeSource refs={[...CODE_REFS.rules, ...CODE_REFS.lateness]} />
      </>
    ),
  },
];

export default function Rules() {
  return (
    <TextPage
      title="Fejlesztői útmutató"
      lead={
        <p>
          A Kréta nyers adatokat ad, az átlagot és a mulasztások összegét a kliens számolja ki. Ezek a szabályok a Pala
          nevű nyílt forráskódú kliens fejlesztői leírásából valók: így számol a Pala, és ezekre az eltérésekre
          figyel. Nem hivatalos szabályok, a Kréta saját felülete vagy az iskolád máshogy is számolhat.
        </p>
      }
      sections={SECTIONS}
    />
  );
}
