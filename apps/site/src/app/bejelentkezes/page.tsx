import type { Metadata } from "next";
import type { App } from "@kreta-docs/schema";
import { AppLinkList, AppLinks } from "@/components/AppLinks";
import { CodeSource } from "@/components/CodeSource";
import { EndpointLink } from "@/components/EndpointLink";
import { type Section, TextPage } from "@/components/TextPage";
import { getData } from "@/lib/data";
import { loginWays } from "@/lib/login-ways";

export const metadata: Metadata = {
  title: "Bejelentkezés",
  description: "Hogyan jut egy alkalmazás Kréta-tokenhez, meddig él a token, hogyan újítható meg, és melyik projekt hogyan lép be.",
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

const REFRESH_REQUEST = `POST /connect/token
Host: idp.e-kreta.hu
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token
&client_id=KLIENSNEV
&institute_code=ISKOLAKOD
&refresh_token=LEGUTOBBI_FRISSITO_TOKEN`;

const Sample = ({ text, label }: { text: string; label: string }) => (
  <pre tabIndex={0} aria-label={label} className="mt-4 max-w-[62ch] overflow-x-auto rounded-control bg-sheet p-4 font-mono text-small leading-relaxed">
    {text}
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
              az <EndpointLink id="idp/connect-authorize" path="/connect/authorize" /> címet. Elküldi a lenyomatot, a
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
          <CodeSource refs={[
            ["radir", "RadirKit/Sources/RadirKit/Kreta/LoginRequest.swift", 14],
            ["radir", "web/public/kreta-api/index.html", 127],
            ["kreta-ora", "README.md", 56],
          ]} />
          <Sample text={CODE_REQUEST} label="A kód beváltása, kitalált értékekkel" />
          <p>
            A minta értékei kitaláltak, és a sortörések csak az olvasást segítik: a valódi törzs egyetlen sor, benne
            minden érték URL-kódolva.
          </p>
          <h3>Kliensnév és visszatérési cím</h3>
          <p>
            A kliensnév mondja meg a Krétának, melyik alkalmazás lép be. A {TOKEN} oldala
            szerint a ma is fejlesztett kliensek többsége a hivatalos tanulói alkalmazás nevét küldi: <code>kreta-ellenorzo-student-mobile-ios</code> vagy{" "}
            <code>kreta-ellenorzo-student-mobile-android</code>. Az ehhez tartozó visszatérési
            cím <code>https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect</code>. Ez a Kréta saját címe, ezért
            az alkalmazásnak a webnézetben kell figyelnie, mikor ér oda a böngésző.
            A többi kliensnév is annak a végpontnak az oldalán olvasható.
          </p>
          <CodeSource refs={[["kreta-ora", "README.md", 54], ["kreta-api", "README.md", 81]]} />
        </>
      ),
    },
    {
      id: "captcha",
      title: "Captcha és kétfaktoros belépés",
      body: (
        <>
          <p>
            Ezeket a lépéseket mindig a felhasználó fejezi be, a Kréta saját oldalán. Az ő fiókját védik, és a
            kétfaktoros belépést ő maga kapcsolta be. Ez az oldal nem ír le módszert a megkerülésükre.
          </p>
          <p>
            Ha az alkalmazás a Kréta oldalát nyitja meg, nincs külön teendője: a lépés ott jelenik meg, ahol a
            felhasználó amúgy is van. Ha saját űrlapja van, fel kell ismernie, hogy a Kréta további lépést kér, és a
            belépést át kell adnia a Kréta oldalának. Így tesz a Pala és a KRÉTA Student. Az
            ekreta-caldav captchánál leáll, és kéri a felhasználót, hogy lépjen be kézzel.
          </p>
          <CodeSource refs={[
            ["pala", "lib/api/client.dart", 45],
            ["kreta-student-ios-app", "KretaStudent/App/Authentication/OIDCAuthenticator.swift", 42],
            ["ekreta-caldav", "README.md", 86],
          ]} />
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
            A Kréta Óra például iOS-en a Kulcskarikában, Androidon a Keystore-ral titkosítva tartja, és az órára csak
            a kész órarendet küldi át, a tokent nem.
          </p>
          <CodeSource refs={[["kreta-ora", "README.md", 58]]} />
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
          <CodeSource refs={[["kreta-api", "README.md", 61], ["radir", "web/public/kreta-api/index.html", 226]]} />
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
              érvénytelent küld. A Pala ezért zárolja a megújítást.
            </li>
            <li>
              A frissítő tokenben lehet <code>+</code> jel. Űrlapként küldve ez szóközt jelent, ezért <code>%2B</code>{" "}
              alakban kell elküldeni. A legtöbb HTTP-könyvtár ezt magától elvégzi.
            </li>
          </ul>
          <CodeSource refs={[
            ["kreta-tui", "src/api/auth.rs", 86],
            ["pala", "extension/shared/kreta_api.js", 1017],
            ["radir", "web/public/kreta-api/index.html", 212],
            ["radir", "web/public/kreta-api/index.html", 227],
            ["radir", "web/public/kreta-api/index.html", 451],
          ]} />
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
          <CodeSource refs={[
            ["kreta-tui", "src/api/client.rs", 57],
            ["radir", "RadirKit/Sources/RadirKit/Kreta/KretaSession.swift", 48],
            ["uzenofuzet", "core/src/kreta/client.ts", 130],
            ["sulihub", "kreta_api.py", 573],
            ["grafit", "app/src/main/java/hu/grafit/data/KretaSync.kt", 106],
            ["firka", "firka/lib/api/client/kreta_client.dart", 423],
          ]} />
          <h3>498: lejárt munkamenet</h3>
          <p>
            Ezt a kódot egyetlen projekt, a webkreta kezeli. Ugyanúgy lejárt munkamenetnek veszi, mint a 401-et, de
            nem újít meg semmit: új belépést kér a hívótól, mert sütikkel dolgozik, nem tokennel.
          </p>
          <CodeSource refs={[["webkreta", "src/http/transport.ts", 12]]} />
          <h3>403: nincs hozzáférés</h3>
          <p>Ebben a kliensek nem egységesek:</p>
          <ul>
            <li>
              A Grafit és a KRETÉN hiányzó jogosultságnak veszi. A KRETÉN Desktop a csak gondviselőknek
              szóló adatoknál számít rá, és üresen hagyja őket.
            </li>
            <li>
              Az Okos Kréta és a Kreta Home Assistant egyszer új tokent kér, és megismétli a kérést. Az Okos Kréta a
              második 403-at már úgy érti, hogy az iskola ehhez az adathoz nem ad hozzáférést.
            </li>
            <li>A KrétaSync, a Nexus és a KRÉTA Student lejárt belépésnek tekinti.</li>
            <li>A KRÉTA Plusz a túl sok kéréssel (429) egyformán kezeli: szünetet tart, addig a tárolt adatot mutatja.</li>
          </ul>
          <CodeSource refs={[
            ["grafit", "app/src/main/java/hu/grafit/data/KretaApi.kt", 56],
            ["micr0softstore-kreten", "api_diagnostics.py", 36],
            ["kreten-desktop", "crates/kreten-core/src/sync.rs", 280],
            ["okos-kreta", "custom_components/okos_kreta/api.py", 285],
            ["kreta-homeassistant", "custom_components/kreta/api/client.py", 432],
            ["kretasync", "src/kreta/client.ts", 153],
            ["nexus-chat", "src/lib/kreta/server.ts", 140],
            ["kreta-student-ios-app", "KretaStudent/App/Networking/KretaAPIClient.swift", 126],
            ["kreta-plusz", "kreta_plusz/kreta.py", 325],
          ]} />
          <p>
            Akárhogy döntesz, ne ismételd a kérést vég nélkül. Amihez a felhasználónak nincs joga, azt a kliens se
            próbálja más úton elérni.
          </p>
          <h3>Elutasított megújítás</h3>
          <p>
            Ha a {TOKEN} 400-at vagy 401-et ad, a frissítő token lejárt, vagy már felhasználták. Ilyenkor nincs
            értelme újra próbálni, a felhasználónak újra be kell lépnie. Hálózati hibánál viszont a token még jó
            lehet, ezért azt a kettőt érdemes külön kezelni.
          </p>
          <CodeSource refs={[["pala", "lib/api/client.dart", 944], ["kretasync", "src/kreta/client.ts", 99]]} />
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
          <CodeSource refs={[["pala", "app/lib/state/app_model.dart", 270]]} />
          {revoking.size > 0 && (
            <>
              <p>Ezek a projektek vonják vissza a tokent:</p>
              <AppLinkList apps={apps.filter((a) => revoking.has(a.slug))} />
            </>
          )}
        </>
      ),
    },
    {
      id: "mas-utak",
      title: "Más utak, amelyeket a projektekben találtunk",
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
            kétfaktoros lépés jön, a felhasználót úgyis át kell küldeni a Kréta oldalára.
          </p>
          <CodeSource refs={[
            ["radir", "web/public/kreta-api/index.html", 147],
            ["radir", "web/public/kreta-api/index.html", 152],
            ["kreta-tui", "src/api/auth.rs", 213],
          ]} />
          <h3>Token névért és jelszóért</h3>
          <p>
            A kérés közvetlenül a nevet és a jelszót küldi el a {TOKEN} címre, <code>grant_type=password</code>{" "}
            mezővel, vagy az iskola saját címén lévő{" "}
            <EndpointLink id="legacy/idp-api-v1-token" path="/idp/api/v1/Token" /> végpontra. A Radír leírása
            mindkettőt elavultnak jelöli, új klienshez ne ezt válaszd.
          </p>
          <CodeSource refs={[["radir", "web/public/kreta-api/index.html", 440], ["radir", "web/public/kreta-api/index.html", 442]]} />
          <h3>Az iskola webes felülete</h3>
          <p>
            Néhány projekt nem a mobil API-t használja, hanem a böngészős naplót. Ott a munkamenetet sütik tartják
            fenn, nem token.
          </p>
          <CodeSource refs={[
            ["webkreta", "README.md", 558],
            ["kreta-student-ios-app", "KretaStudent/App/Authentication/OIDCAuthenticator.swift", 37],
          ]} />
        </>
      ),
    },
    {
      id: "projektek",
      title: "Melyik projekt hogyan lép be",
      body: (
        <>
          <p>
            Amelyik projekt két utat is ismer, mindkét helyen szerepel. A részletek az alkalmazások oldalán vannak.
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
        <p>
          A mobil API csak hozzáférési tokennel adja ki a tanuló adatait. Ez az oldal azt írja le, hogyan jut hozzá egy
          alkalmazás, mi történik, amikor lejár, és melyik projekt melyik utat választotta. A leírás nyilvános
          projektek kódján és leírásain alapul, nem hivatalos dokumentáción.
        </p>
      }
      sections={sections()}
    />
  );
}
