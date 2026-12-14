# Közreműködés

Az oldal szövege magyar, a kód, az azonosítók, a fájlnevek és az adatkulcsok angolok. Emojit sehová nem írunk.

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
