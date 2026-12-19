# Közreműködés

Az oldal szövege magyar, a kód, az azonosítók, a fájlnevek és az adatkulcsok angolok. Emojit sehová nem írunk.

## Előkészítés

A munkához a [Bun](https://bun.sh) kell, abból is a `.bun-version` fájlban megadott változat (most 1.4.5), mellette pedig a Node 24 (a kontrasztellenőrző script fut vele). A Bun telepítéséhez nem kell rendszergazdai jog:

```
# Windows (PowerShell)
powershell -c "irm bun.sh/install.ps1 | iex"
# Linux és macOS
curl -fsSL https://bun.sh/install | bash
```

Utána a tároló mappájában:

```
bun --version            # egyezzen a .bun-version tartalmával
bun install --frozen-lockfile
```

A tároló csak Bunnal működik, npm-mel, pnpm-mel vagy Yarnnal nem. A függőségeket a `bun.lock` rögzíti, a tesztek a `bun:test` futtatóval mennek, a gyakorlószerver és a letölthető program pedig a Bun saját eszközeit használja (`Bun.serve`, `bun build --compile`). Más csomagkezelő más zárolófájlt írna, és a függőségek eltérnének attól, amit a CI ellenőriz. Ezért ne tegyél be `package-lock.json`, `pnpm-lock.yaml` vagy `yarn.lock` fájlt.

Az oldal olvasásához semmi nem kell, a gyakorlószerverhez és a saját fiókos eszközhöz pedig elég a [letölthető program](https://github.com/CsPS0/kreta-docs/releases), amelyben benne van a Bun.

## Egy adatfájl

Egy végpont egy fájl: `data/endpoints/<csoport>/<név>.yaml`. Ez a valódi `data/endpoints/mobile/profil-aktiv.yaml` fájl:

```yaml
id: mobile/profil-aktiv
group: mobile
host: school
path: /ellenorzo/v3/profil/aktiv
address: confirmed
title: Alkalmazáshasználat jelzése
summary: A neve szerint azt jelzi a szervernek, hogy a felhasználó éppen használja az alkalmazást.
why:
  text: A vizsgált kliensek közül csak a kreta-api könyvtárban szerepel. Nem ismert, hogy valamelyik alkalmazás használja-e.
  origin: our-reading
quirks:
  - A kreta-api `postAppUsage` néven, törzs nélkül küldi. Hogy a szerver mire használja, nem ismert.
reviewed: false
verified: null
operations:
  - method: POST
    effect: write
    params: []
    responseNote: Nem ismert; egyik kliens sem olvas ki belőle adatot.
    errors: []
usage:
  - app: kreta-api
    method: POST
    state: called
    how: A könyvtár `postAppUsage` függvénye küldi el, törzs nélkül.
    evidence:
      - file: MobileApi.cs
        line: 200
sources:
  - nzx
```

A szerkezetet a `packages/schema/src/types.ts` írja le, és a `bun run check` ellenőrzi. A `usage.app` értéke egy létező program neve a `data/apps/` mappából. A `sources` a `data/sources.yaml` forrásainak nevét sorolja fel. A `verified` csak akkor nem `null`, ha valaki saját fiókkal ellenőrizte, és megadja a dátumot és a fiókok számát (`date`, `accounts`). A `bun run check --complete` kéri a `why` mezőt, és a válaszhoz vagy egy `response` mezőlistát (a `data/fields/` mappából), vagy egy `responseNote` magyarázatot.

## Állapotok és hatás

- `usage.state`: `called` (a kód elküldi a kérést, vagy megnyitja a maga által összerakott címet), `defined-only` (megvan, de semmi nem hívja, vagy ki van kommentezve), `docs-only` (csak dokumentáció említi), `unchecked` (az import találta, még senki nem nézte meg).
- `operations.effect`: `read` (csak olvas), `write` (módosít vagy küld valamit), `unknown` (nem ismert).
- Ha valami nem ismert, ne találd ki: a módszer és a hatás lehet `unknown`, de a `responseNote`-ban röviden írd le, mit nem tudunk. A `bun run check --complete` ezt kéri. Az oldal ilyenkor `Nem ismert`-et ír ki.

## Bizonyíték

- Egy hívás bizonyítékai (`file` és `line`) a rögzített commitban (`data/repos.yaml`) vannak, és legalább az egyik sornak magát a címet kell tartalmaznia. Az ellenőrzés a `bun run collect evidence` paranccsal fut.
- A `called` állapothoz kell az a sor is, amely a kérést elküldi, nem csak az, amelyikben a cím áll. Könyvtárnál elég egy nyilvános függvény, amely küld.
- A böngészőben megnyitott hivatkozás vagy gomb csak akkor `called`, ha az alkalmazás maga állítja össze a címet, és a felhasználó műveletére megnyitja. Ilyenkor a `how` mondja meg, hogy hivatkozásról van szó.
- A `collect evidence` figyelmeztetésként (nem hibaként) kiírja azokat a `called` használatokat, amelyeknek egyik sora sem látszik kérés küldésének. Ilyenkor vedd fel a küldő sort. Ha a hívás enélkül is kiderül a sorokból, és elolvastad a kódot, írd be a `data/checked-calls.yaml` fájlba, indoklással.
- Dokumentációra webcímmel (`url`, `readOn` dátummal) hivatkozz.
- A megbízhatóságot nem írjuk be: a függetlenül dolgozó forráscsaládok számából számolja az oldal. Ugyanannak a családnak két programja egy erősségnek számít.
- A `data/history.yaml` eseményeihez (`date`, `kind`, `title`, `text`) legalább egy forrás kell, `url` és teljes dátumú `readOn` mezővel, és az eseményeknek időrendben kell állniuk.
- A `data/manual.yaml` a mintakereső által nem talált címeket és a kihagyandó sorokat sorolja fel, a `data/corrections.yaml` a téves olvasatok javításait. Mindegyik bejegyzés indoklást kér.

## Gyakorlószerver: személyek, helyzetek és példakliensek

- Új kitalált személy felvételéhez hozz létre egy `data/practice/people/<azonosito>.yaml` fájlt a meglévő személyek sémája szerint, majd vedd fel a hozzá tartozó fiókokat a `data/practice/accounts.yaml` fájlba (kitalált jelszóval és `person: <azonosito>` hivatkozással). A `bun run check` mindkettőt ellenőrzi.
- Új helyzet felvételéhez add hozzá a `data/practice/situations.yaml` listához (`id`, `title`, `effect`, `source` mezőkkel; ha nincs külső hivatkozás, írd a megjegyzésbe a `Saját döntés` jelzést), valósítsd meg a viselkedését a `packages/server` kezelőiben, és írj rá tesztet a `packages/server/test/situations.test.ts` fájlban.
- Az `examples/` alatti négynyelvű klienspéldák futtatásához az alábbi eszközök kellenek: `bun` (`examples/js`), Dart SDK (`examples/dart`), Python 3 (`examples/python`), valamint .NET 10 SDK (`examples/csharp`). A `packages/server/test/examples.test.ts` csak azokat a nyelveket futtatja le, amelyek eszköze elérhető a gépen; ha be van állítva a `PALA_DIR` változó egy Pala munkakönyvtárra, a böngészőbővítmény-teszt is lefut (a tároló csak olvasható marad).

## Átnézés

Minden végpont `reviewed: false` értékkel indul, és az oldal addig kiírja mellé: „ember még nem nézte át, hibás lehet”. Az adatok a projektek kódjából és leírásaiból készültek, és ember még nem ellenőrizte őket rendesen: bármelyik lehet hibás, használhatatlan, vagy egyáltalán nem működik. Ezért minden átnézés a közösség hasznára van. Átnézni bárki tud, Kréta-fiók nem kell hozzá, csak a források.

Egy végpont átnézése:

1. Nyisd meg a végpont fájlját (`data/endpoints/<csoport>/<név>.yaml`) és az oldalát.
2. Nyisd meg a `usage` alatti bizonyítékokat: a fájlt és a sort a `data/repos.yaml` szerint rögzített commitban, dokumentációnál a webcímet. A végpont oldala mindegyikre hivatkozik.
3. Vesd össze a leírást a forrásokkal:
   - a címet a kis- és nagybetűkkel együtt, és a hosztot;
   - a módszert (`GET`, `POST` és a többi), és hogy olvas vagy módosít (`effect`);
   - a paramétereket: a nevüket, a helyüket (cím, lekérdezés, törzs), és hogy kötelezők-e;
   - a válasz mezőit és típusait a `data/fields/` listában;
   - a `usage.state` értékét (`called`, `defined-only` és a többi) a kódhoz képest;
   - a `summary`, a `why` és a `quirks` mondatait: mindegyik következik-e a forrásból, és ha csak következtetés, jelölve van-e (`origin: our-reading`).
4. Ha valami eltér, javítsd a fájlban.
5. Ha minden egyezik, vagy a javítás után egyezik, írd át `reviewed: true` értékre.

A `reviewed: true` azt jelenti, hogy a leírás egyezik a forrásokkal, nem azt, hogy a végpont ma működik. Azt a `verified` mező mutatja (lásd lent).

A pull request leírásában sorold fel:

- az átnézett végpontok azonosítóját;
- végpontonként a megnézett forrásokat (fájl és sor, vagy webcím);
- mit javítottál, és mit nem tudtál eldönteni.

Egy pull request legfeljebb tíz végpontot nézzen át, hogy a karbantartó végig tudja követni. Az átnézés akkor jelenik meg az oldalon, amikor a karbantartó a felsorolt források alapján elfogadja és beolvasztja a pull requestet.

Ne hivatkozz olyanra, amit más nem tud megnyitni: saját emlékre, egy alkalmazás viselkedésére vagy magánbeszélgetésre. Valódi választ, képernyőképet, nevet, azonosítót, tokent és iskolakódot ne tegyél a pull requestbe, a sajátodat sem.

A pull request és a commitok nyilvánosak. Látszik rajtuk a GitHub-felhasználóneved, és a commitokban a git beállított e-mail-címe is. Ha ezt nem szeretnéd, a GitHub beállításaiban kérhetsz `noreply` e-mail-címet, és a gitben azt állítsd be.

## Ellenőrzés saját fiókkal

A `verified` mező akkor kap értéket, ha valaki saját fiókkal lefuttatta az ellenőrzést, és a válasz egyezett a leírással. Az ellenőrzés a saját gépeden fut, a leírása az oldal Saját fiók lapján van:

```
bun run real:check
bun run real:check --egy-forras
```

- A végén egy `kreta-ellenorzes-<nap>.json` jelentés készül. Nincs benne érték, név, azonosító vagy iskolakód, csak végpontok, mezőnevek és típusok. Megosztás előtt nyisd meg, és nézd át magad is.
- Ami eddig ellenőrizve van, és ami kimaradt, az [ELLENORZES.md](ELLENORZES.md) fájlban áll.
- A jelentést hibajegyhez csatolhatod. A `verified` mezőt (`date`, `accounts`) a karbantartó írja át a jelentések alapján. Az „üres lista” eredmény nem számít egyezésnek.
- Más fióktípussal (például gondviselőivel) futtatott ellenőrzés olyan végpontokat is lefedhet, amelyeket a diákfiók nem ér el.
- A belépés végén kapott `oauthredirect` címet csak a terminálba másold be, máshová ne: hibajegybe, csevegésbe vagy képernyőképre se.

## Szabályok

- Nem másolunk szöveget, kódot vagy mintaválaszt licenc nélküli forrásból. A Firka és a tinta-naplo (CC BY-NC-SA) is csak tényforrás. Saját szavaiddal írj.
- Nem írunk valódi személyre vonatkozó adatot: se nevet, se jegyet, se azonosítót, se jelszót, se tokent. A mintaértékek kitaláltak.
- Valódi iskolakód nem kerül be, csak közismert példa (például `klik123`).
- A `data/excluded-sources.yaml` azokat a fájlokat sorolja fel, amelyekre nem hivatkozunk, mert nem alkalmasak forrásnak. Ilyen fájlt nem olvasunk, nem linkelünk és nem használunk bizonyítéknak. A lista fájlútvonalakra szól: ha egy tároló új commitra kerül, és egy ilyen fájl átnevezése után más néven jelenik meg, a listát frissíteni kell.
- Nincs Kréta-logó, és nem készítünk a belépő oldalhoz hasonlót.
- Nem küldünk kérést KRÉTA-szervernek, és letöltött tárolóból semmit nem futtatunk.

## Mit kell lefuttatni

Beküldés előtt mindegyiknek hibátlanul le kell futnia:

```
bun run typecheck
bun run lint
bun run check
bun run check --complete
bun run build
bun test
node apps/site/scripts/check-contrast.mjs
```

A `bun test` előtt futtasd le a `bun run build` parancsot: az oldal tesztjei az elkészült oldalt olvassák. A CI (`.github/workflows/ci.yml`) ugyanezt futtatja. A CI nem használ titkot, és nem küld kérést KRÉTA-szervernek. A letöltött tárolókat igénylő tesztek a `.cache` mappa nélkül kimaradnak, és a kimenetben `skip` jelzi őket.

## Commit

Conventional Commits: `feat:`, `fix(data):`, `docs:`, `ci:`. A leírás rövid, MI-szerzőséget nem jelölünk.
