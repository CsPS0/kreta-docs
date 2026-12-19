import type { Metadata } from "next";
import Link from "next/link";
import type { App } from "@kreta-docs/schema";
import { AppLinkList, AppLinks } from "@/components/AppLinks";
import { Code } from "@/components/Code";
import { CodeSource } from "@/components/CodeSource";
import { EndpointLink } from "@/components/EndpointLink";
import { type Section, TextPage } from "@/components/TextPage";
import { CODE_REFS } from "@/lib/code-refs";
import { getData } from "@/lib/data";
import { loginWays } from "@/lib/login-ways";

export const metadata: Metadata = {
  title: "Hogyan lép be egy alkalmazás",
  description: "Nem hivatalos leírás fejlesztőknek: hogyan jut egy alkalmazás Kréta-tokenhez, meddig él a token, hogyan újítható meg, és melyik projekt hogyan lép be.",
};

const TOKEN = <EndpointLink id="idp/connect-token" path="/connect/token" />;
const LOGIN = <EndpointLink id="idp/account-login" path="/Account/Login" />;

const CODE_REQUEST = `POST /connect/token
Host: idp.e-kreta.hu
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code
&client_id=KLIENSNEV
&redirect_uri=VISSZATERESI_CIM
&code=KAPOTT_KOD
&code_verifier=SAJAT_VELETLEN_ERTEK`;

// The scope is the one Pala asks for (packages/real/src/kreta.ts); the line breaks are for reading.
const AUTHORIZE_REQUEST = `GET /connect/authorize
Host: idp.e-kreta.hu

?client_id=KLIENSNEV
&redirect_uri=VISSZATERESI_CIM
&response_type=code
&scope=openid email offline_access kreta-ellenorzo-webapi.public kreta-eugyintezes-webapi.public kreta-fileservice-webapi.public kreta-mobile-global-webapi.public kreta-dkt-webapi.public kreta-ier-webapi.public
&code_challenge=LENYOMAT
&code_challenge_method=S256
&state=VELETLEN_ERTEK
&prompt=login`;

const REFRESH_REQUEST = `POST /connect/token
Host: idp.e-kreta.hu
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token
&client_id=KLIENSNEV
&institute_code=ISKOLAKOD
&refresh_token=LEGUTOBBI_FRISSITO_TOKEN`;

const Sample = ({ text, label }: { text: string; label: string }) => (
  <pre role="region" tabIndex={0} aria-label={label} className="mt-4 max-w-[62ch] overflow-x-auto rounded-control bg-sheet p-4 font-mono text-small leading-relaxed">
    <Code code={text} lang="http" />
  </pre>
);

const Way = ({ title, children, apps }: { title: string; children: string; apps: readonly App[] }) =>
  apps.length > 0 && (
    <>
      <h3>{title} ({apps.length})</h3>
      <p>{children}</p>
      <AppLinkList apps={apps} />
    </>
  );

function sections(): Section[] {
  const { apps, endpoints } = getData();
  const ways = loginWays(apps);
  const revoking = new Set(endpoints.find((e) => e.id === "idp/connect-revocation")?.usage
    .filter((u) => u.state === "called").map((u) => u.app));

  return [
    {
      id: "kreta-oldalan",
      title: "Belépés a Kréta saját oldalán",
      body: (
        <>
          <p>
            Első klienshez ezt az utat érdemes választani. A felhasználó a Kréta oldalán lép be, az alkalmazás
            pedig csak egy egyszer használható kódot kap, és azt váltja tokenre. Az eljárás szabványos: OAuth 2.0,
            PKCE kiegészítéssel (<a href="https://www.rfc-editor.org/rfc/rfc7636" rel="noreferrer">RFC 7636</a>).
          </p>
          <ol>
            <li>
              Az alkalmazás minden belépéshez új véletlen szöveget készít (<code>code_verifier</code>), és kiszámolja
              ennek SHA-256 lenyomatát (<code>code_challenge</code>). A lenyomatot most küldi el, az eredeti szöveget
              csak a végén. Így egy elfogott kóddal más nem kaphat tokent.
            </li>
            <li>
              Webnézetben vagy böngészőben megnyitja
              a <EndpointLink id="idp/connect-authorize" path="/connect/authorize" /> címet. Elküldi a lenyomatot, a
              kliensnevét, a visszatérési címet, a kért jogosultságokat és egy véletlen <code>state</code> értéket.
              A paraméterek teljes listája a végpont oldalán van.
            </li>
            <li>
              A felhasználó a Kréta oldalán választ iskolát, megadja a nevét és a jelszavát, és ha kell, elvégzi a
              további lépéseket is. A jelszót az alkalmazás nem kéri be és nem is olvassa ki.
            </li>
            <li>
              A Kréta a visszatérési címre irányítja a böngészőt, a cím végén a <code>code</code> és
              a <code>state</code> értékkel. Az alkalmazás itt állítja meg a webnézetet. Csak akkor fogadja el a
              kódot, ha a gépnév és az útvonal pontosan egyezik, és a <code>state</code> az, amit ő küldött.
            </li>
            <li>
              A kódot és az eredeti véletlen szöveget elküldi a {TOKEN} címre. A válaszban jön a hozzáférési token, a
              frissítő token és az, hogy hány másodpercig él az első.
            </li>
          </ol>
          <CodeSource refs={CODE_REFS.officialPage} />
          <Sample text={AUTHORIZE_REQUEST} label="A belépés megnyitása, kitalált értékekkel" />
          <p>
            A <code>scope</code> itt az, amit a Pala kér; a többi kliens listája a végpont oldalán olvasható. A
            szóközöket a valódi címben <code>%20</code> jelöli.
          </p>
          <Sample text={CODE_REQUEST} label="A kód beváltása, kitalált értékekkel" />
          <p>
            A minta értékei kitaláltak, és a sortörések csak az olvasást segítik: a valódi törzs egyetlen sor, benne
            minden érték URL-kódolva.
          </p>
          <p>
            Az egész folyamat valódi fiók nélkül is végigpróbálható a{" "}
            <Link href="/gyakorloszerver#fiokok" prefetch={false}>gyakorlószerver</Link> kitalált fiókjaival, a
            helyi címeken (<Link href="/gyakorloszerver#cimek" prefetch={false}>Címek és előtagok</Link>).
          </p>
          <h3>Kliensnév és visszatérési cím</h3>
          <p>
            A kliensnév mondja meg a Krétának, melyik alkalmazás lép be. A {TOKEN} oldala
            szerint a ma is fejlesztett kliensek többsége a hivatalos tanulói alkalmazás nevét küldi: <code>kreta-ellenorzo-student-mobile-ios</code> vagy{" "}
            <code>kreta-ellenorzo-student-mobile-android</code>. Az ehhez tartozó visszatérési
            cím <code>https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect</code>. Ez a Kréta saját címe, ezért
            az alkalmazásnak a webnézetben kell figyelnie, mikor ér oda a böngésző.
            A többi kliensnév is annak a végpontnak az oldalán olvasható: a szülői és a tanári alkalmazásoknak saját
            nevük van, a Fecnify tanári része például a <code>kreta-naplo-mobile-ios</code> nevet küldi.
          </p>
          <h3>Az iskolakód</h3>
          <p>
            A token kéréséhez és a tanuló adataihoz kell az iskola kódja. Ez az iskola Kréta-címének első része: az{" "}
            <code>iskolakod.e-kreta.hu</code> címnél <code>iskolakod</code>. Kereséshez a{" "}
            <Link href="/vegpontok/idp/logininstituteselector" prefetch={false}>belépés iskolakeresője</Link> és a{" "}
            <Link href="/vegpontok/global/intezmenyek-kreta-publikus" prefetch={false}>nyilvános intézménylista</Link> való.
          </p>
          <p>
            Hogy egy nem hivatalos alkalmazás küldheti-e a hivatalos alkalmazás nevét, azt a Kréta felhasználási
            feltételei döntik el, nem ez az oldal. Az oldal csak leírja, mit tesznek a projektek.
          </p>
          <CodeSource refs={CODE_REFS.clientName} />
        </>
      ),
    },
    {
      id: "captcha",
      title: "Captcha és kétfaktoros belépés",
      body: (
        <>
          <p>
            Ezeket a lépéseket hagyd a felhasználóra, a Kréta saját oldalán. Az ő fiókját védik. Van projekt, amely a
            kétfaktoros kódot maga kéri be; új klienshez ezt ne vedd át. Ez az oldal nem ír le módszert a
            megkerülésükre.
          </p>
          <p>
            Ha az alkalmazás a Kréta oldalát nyitja meg, nincs külön teendője: a lépés ott jelenik meg, ahol a
            felhasználó amúgy is van. Ha saját űrlapja van, fel kell ismernie, hogy a Kréta további lépést kér, és a
            belépést át kell adnia a Kréta oldalának. Így tesz a Pala és a KRÉTA Student. Az
            ekreta-caldav captchánál leáll, és kéri a felhasználót, hogy lépjen be kézzel.
          </p>
          <CodeSource refs={CODE_REFS.extraSteps} />
        </>
      ),
    },
    {
      id: "tarolas",
      title: "A token olyan, mint a jelszó",
      body: (
        <>
          <p>
            Aki megszerzi a tokent, a felhasználó nevében kérhet le adatot, és módosíthat is. A frissítő tokennel ezt
            új belépés nélkül, újra és újra megteheti. Ezért a token csak a felhasználó saját eszközén legyen, a
            rendszer erre való tárolójában. Ne kerüljön naplóba, hibajegybe, képernyőképre vagy a projekt tárolójába,
            és ne menjen át más szerverén.
          </p>
          <p>
            A Kréta Óra például iOS-en a Kulcskarikában, Androidon a Keystore-ral titkosítva tartja, és az Apple Watchra
            csak a kész órarendet küldi át, a tokent nem.
          </p>
          <CodeSource refs={CODE_REFS.storage} />
        </>
      ),
    },
    {
      id: "megujitas",
      title: "Meddig él a token, és hogyan újul meg",
      body: (
        <>
          <p>
            A hozzáférési token rövid életű. A válasz <code>expires_in</code> mezője mondja meg, hány másodpercig jó;
            a Kréta API és a Radír leírása szerint ez nagyjából 30 perc. A kódban mindig a kapott értékkel számolj.
            A frissítő token élettartamát a források nem adják meg.
          </p>
          <CodeSource refs={CODE_REFS.tokenLife} />
          <Sample text={REFRESH_REQUEST} label="A token megújítása, kitalált értékekkel" />
          <ul>
            <li>
              Érdemes kicsivel a lejárat előtt megújítani: a kreta-tui 30 másodperccel, a Pala bővítménye 2 perccel
              előbb teszi.
            </li>
            <li>
              A válaszban új frissítő token is jöhet. Azonnal mentsd el, mert a Pala és a Radír szerint a régi
              többé nem használható.
            </li>
            <li>
              Egyszerre csak egy megújítás fusson. Ha két kérés ugyanazt a frissítő tokent küldi el, a második már
              érvénytelen tokent küld. A Pala ezért zárolja a megújítást.
            </li>
            <li>
              A frissítő tokenben lehet <code>+</code> jel. Űrlapként küldve ez szóközt jelent, ezért <code>%2B</code>{" "}
              alakban kell elküldeni. A legtöbb HTTP-könyvtár ezt magától elvégzi.
            </li>
          </ul>
          <CodeSource refs={CODE_REFS.renewal} />
        </>
      ),
    },
    {
      id: "elutasitas",
      title: "Ha a Kréta elutasít egy kérést",
      body: (
        <>
          <p>
            A végpontok oldalain csak az eltérő esetek szerepelnek. Ami mindenhol előfordulhat, az itt van, azzal
            együtt, hogy a kliensek mit kezdenek vele.
          </p>
          <h3>401: lejárt vagy érvénytelen token</h3>
          <p>
            A bevált megoldás: egy megújítás, majd a kérés egyszeri megismétlése. Ha ez sem segít, a kliens hibát
            jelez vagy új belépést kér. Így működik például a kreta-tui, a Radír, az Üzenőfüzet, a SuliHub, a Grafit
            és a Firka.
          </p>
          <CodeSource refs={CODE_REFS.status401} />
          <h3>498: a webkreta szerint lejárt munkamenet</h3>
          <p>
            Ezt a kódot az átnézett projektek közül csak a webkreta kezeli, a 401-gyel egyformán. Az iskola webes
            felületén új belépést kér a hívótól. A DKT-nél és az e-ügyintézésnél előbb új munkamenetet nyit, és
            egyszer megismétli a kérést.
          </p>
          <CodeSource refs={CODE_REFS.status498} />
          <h3>403: nincs hozzáférés</h3>
          <p>Ebben a kliensek nem egységesek:</p>
          <ul>
            <li>
              A Grafit és a KRETÉN hiányzó jogosultságnak veszi. A KRETÉN Desktop a csak gondviselőknek
              szóló adatoknál számít rá, és üresen hagyja őket.
            </li>
            <li>
              Az Okos Kréta és a Kreta Home Assistant egyszer új tokent kér, és megismétli a kérést. Az Okos Kréta a
              második 403-at már úgy érti, hogy a Kréta ehhez az adathoz nem ad hozzáférést.
            </li>
            <li>A KrétaSync, a Nexus és a KRÉTA Student lejárt belépésnek tekinti.</li>
            <li>A KRÉTA Plusz a túl sok kéréssel (429) egyformán kezeli: szünetet tart, addig a tárolt adatot mutatja.</li>
          </ul>
          <CodeSource refs={CODE_REFS.status403} />
          <p>
            Akárhogy döntesz, ne ismételd a kérést vég nélkül. Amihez a felhasználónak nincs joga, azt a kliens se
            próbálja más úton elérni.
          </p>
          <h3>Elutasított megújítás</h3>
          <p>
            Ha a {TOKEN} 400-at vagy 401-et ad, nézd meg az <code>error</code> mezőt.
            Az <code>invalid_grant</code> többnyire azt jelenti, hogy a frissítő token lejárt, vagy már felhasználták:
            ilyenkor új belépés kell. Ugyanezt adhatja egy rosszul kódolt <code>+</code> jel is. Más hibánál előbb a
            kérést ellenőrizd. Hálózati hiba után a token még jó lehet, ezért emiatt ne léptesd ki a felhasználót.
          </p>
          <CodeSource refs={CODE_REFS.refusedRenewal} />
        </>
      ),
    },
    {
      id: "kijelentkezes",
      title: "Kijelentkezés",
      body: (
        <>
          <p>
            Nem elég letörölni a tokent az eszközről: egy korábban lemásolt frissítő token attól még használható.
            Ezért az alkalmazás előbb a <EndpointLink id="idp/connect-revocation" path="/connect/revocation" /> címen
            visszavonatja a frissítő tokent, aztán törli a saját adatait. A helyi törlés akkor is megtörténik, ha a
            visszavonás nem sikerül.
          </p>
          <CodeSource refs={CODE_REFS.logout} />
          {revoking.size > 0 && (
            <>
              <p>Ezekben a projektekben van olyan kód, amely visszavonja a tokent:</p>
              <AppLinkList apps={apps.filter((a) => revoking.has(a.slug))} />
            </>
          )}
        </>
      ),
    },
    {
      id: "mas-utak",
      title: "Más utak a projektekben",
      body: (
        <>
          <h3>Saját űrlap</h3>
          <p>
            Az alkalmazás maga kéri be a nevet és a jelszót, kitölti velük a Kréta belépő oldalának ({LOGIN}) űrlapját,
            majd az átirányításokat követve jut el ugyanahhoz a kódhoz. A Radír leírása
            olyan klienshez említi, amelynek nincs böngészője, például parancssori programhoz, mobilalkalmazáshoz
            viszont nem ajánlja.
          </p>
          <p>
            Három hátránya van. A jelszó átmegy az alkalmazáson, tehát a felhasználónak meg kell bíznia benne. Ha a
            Kréta átalakítja a belépő oldalát, a belépés elromolhat. Ha pedig captcha vagy
            kétfaktoros lépés jön, a felhasználót érdemes átküldeni a Kréta oldalára.
          </p>
          <CodeSource refs={CODE_REFS.ownForm} />
          <h3>Token névért és jelszóért</h3>
          <p>
            A kérés közvetlenül a nevet és a jelszót küldi el a {TOKEN} címre, <code>grant_type=password</code>{" "}
            mezővel, vagy az iskola saját címén lévő{" "}
            <EndpointLink id="legacy/idp-api-v1-token" path="/idp/api/v1/Token" /> végpontra. A Radír leírása
            mindkettőt elavultnak jelöli, új klienshez ne ezt válaszd.
          </p>
          <CodeSource refs={CODE_REFS.password} />
          <h3>Az iskola webes felülete</h3>
          <p>
            Néhány projekt nem a Mobile API-t használja, hanem a böngészős naplót. Ott a munkamenetet sütik tartják
            fenn, nem token.
          </p>
          <CodeSource refs={CODE_REFS.webPortal} />
        </>
      ),
    },
    {
      id: "projektek",
      title: "Melyik projekt hogyan lép be",
      body: (
        <>
          <p>
            Amelyik projekt több utat is ismer, az mindegyiknél szerepel. A részletek az alkalmazások oldalán vannak.
          </p>
          <Way title="A Kréta saját oldalán" apps={ways.page}>
            A felhasználó webnézetben vagy böngészőben, a Kréta oldalán lép be.
          </Way>
          <Way title="Saját űrlappal" apps={ways.form}>
            Az alkalmazás vagy a könyvtár a kapott névvel és jelszóval megy végig a Kréta belépő oldalán.
          </Way>
          <Way title="Token névért és jelszóért" apps={ways.password}>
            A belépő oldal kihagyásával, közvetlenül a névvel és a jelszóval kér tokent.
          </Way>
          <Way title="Az iskola webes felületén" apps={ways.web}>
            A böngészős naplóba lép be, és sütikkel dolgozik.
          </Way>
          {ways.other.length > 0 && (
            <>
              <h3>Egyéb ({ways.other.length})</h3>
              <ul>{ways.other.map((a) => <li key={a.slug}><AppLinks apps={[a]} />: {a.login}</li>)}</ul>
            </>
          )}
        </>
      ),
    },
  ];
}

export default function Login() {
  return (
    <TextPage
      title="Bejelentkezés"
      lead={
        <>
          <p>
            Itt nem lehet belépni a Krétába: ez fejlesztőknek szóló, nem hivatalos leírás. Ha a jegyeidet keresed, az iskolád
            Kréta-címén vagy a hivatalos alkalmazásban lépj be.
          </p>
          <p>
            Röviden: egy jól megírt alkalmazás a Kréta saját belépőoldalára küld. Ott lépsz be, a jelszavadat az
            alkalmazás nem látja, és utána egy ideiglenes kulccsal, tokennel kéri le az adataidat. Van, amelyik
            maga kéri el a jelszót; ezekről a <a href="#mas-utak">Más utak a projektekben</a> rész szól. Az oldal többi
            része fejlesztőknek szól.
          </p>
          <p>
            A Mobile API csak hozzáférési tokennel adja ki a tanuló adatait. Ez az oldal azt írja le, hogyan jut hozzá egy
            alkalmazás, mi történik, amikor lejár, és melyik projekt melyik utat választotta. A leírás nyilvános
            projektek kódján és leírásain alapul, nem hivatalos dokumentáción.
          </p>
        </>
      }
      sections={sections()}
    />
  );
}
