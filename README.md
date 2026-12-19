# kreta-docs

Magyar nyelvű, statikus referenciaoldal a KRÉTA iskolai rendszer nem hivatalos, ismert végpontjairól: melyik cím mire való, milyen paramétert vár, mit ad vissza, és melyik nyílt forrású program hívja meg.

Az oldal: https://kreta-docs.vercel.app

Nem hivatalos oldal. Nincs kapcsolatban a KRÉTA üzemeltetőivel. Az oldal nem tárol és nem közvetít KRÉTA-adatot: nem kér bejelentkezést, nem hív KRÉTA-szervert, nincs benne követés, fiók vagy süti, és a böngészőben sem tárol semmit.

## Honnan származnak az adatok

A hívásoknál ott áll, melyik nyílt forrású program melyik fájljának melyik sorában látszik a cím (rögzített commit mellett), a leírásoknál pedig azt a dokumentációt, amelyik írja. Az összefoglalók és a magyarázatok saját fogalmazásúak, nem idézetek. Ahol a módszer, a paraméterek vagy a válasz nem ismert, ott az oldal ezt `Nem ismert` felirattal jelzi, és nem találgat. A megbízhatóság a függetlenül dolgozó forráscsaládok számából jön, nem becslésből.

## Futtatás

Kell hozzá a [bun](https://bun.sh) 1.4.5 (lásd `.bun-version`) és a Node.

```
bun install
bun run dev          # fejlesztői szerver
bun run build        # statikus oldal az apps/site/out mappába
bun run practice     # helyi gyakorlószerver (http://127.0.0.1:4010)
bun run real         # a saját Kréta-fiókod, csak ezen a gépen (http://127.0.0.1:4020)
bun run real:check   # a valódi válaszok összevetése a leírással
bun test             # tesztek (előtte futtasd a bun run build parancsot)
bun run typecheck    # típusellenőrzés
bun run lint         # kódellenőrzés
bun run check        # az adatfájlok ellenőrzése
bun run check --complete   # a teljesség ellenőrzése is
```

A gyakorlószerver indításához csak `bun` szükséges (opcionálisan `--port <szám>` kapcsolóval). Az `examples/` alatti példakliensek tesztjei a JS/Bun mellett automatikusan lefutnak `dart` (Dart SDK, `pubspec.yaml` függőséggel), `python` vagy `python3` (Python 3 szabványkönyvtár) és `dotnet` (.NET 10 SDK) parancsok megléte esetén.

A letöltött tárolók a `.cache` mappába kerülnek (nincs a gitben), és csak olvasásra kellenek: semmi nem települ, épül vagy fut belőlük.

```
bun run collect fetch --only <tároló>    # egy tároló letöltése a rögzített commitra
bun run collect evidence                 # a bizonyíték-sorok ellenőrzése
bun run collect report --only <tároló>   # mi változott a tárolók legújabb kódjában
```

A `fetch` és a `report` csak olyan mappát ír felül, amelyet ez az eszköz hozott létre (a `.git` mappájában ott a jelölője). Más, nem üres mappához nem nyúl, ezt ki is írja. Ha régebbi, jelölő nélküli letöltésed van, futtasd le egyszer a `bun run collect fetch` parancsot a fő mappából: ott az alapértelmezett `.cache/repos` mappában felismeri és megjelöli őket.

A `report` parancs csak kiír: új címeket, már nem található címeket és elmozdult sorokat. A `data/` mappához nem nyúl, és a rögzített letöltésekhez sem (a legújabb kód a `.cache/newest` mappába kerül). A kézzel felvett címek (`data/manual.yaml`) változását csak részben látja.

A Windowson épített oldal működik, de a böngésző konzoljában 404-es hibák jelennek meg: a Next.js ott más néven menti az előre betöltött fájlokat. Linuxon ez nem fordul elő.

## Letölthető program

Bun nélkül a [kiadások oldaláról](https://github.com/CsPS0/kreta-docs/releases) tölthető le egy program Windowsra, Linuxra és macOS-re (Apple processzorral). Csomagold ki egy mappába; a `data` mappának a program mellett kell maradnia.

A program mappájából, parancssorból indítsd (Windowson `.\kreta-docs.exe`):

```
./kreta-docs gyakorlo     # mint a bun run practice
./kreta-docs valodi       # mint a bun run real
./kreta-docs ellenorzes   # mint a bun run real:check
```

A program nincs aláírva fejlesztői tanúsítvánnyal, ezért az első indításnál a rendszer figyelmeztethet. Hogy a letöltés sértetlen-e, a kiadás `SHA256SUMS.txt` fájljával ellenőrizheted (Linuxon és macOS-en `shasum -a 256 -c SHA256SUMS.txt --ignore-missing`, Windowson `Get-FileHash <fájl>`). A program verzióját a `--verzio` kapcsoló írja ki.

Kiadás: a `main` ágon, tiszta munkakönyvtárral `bun run release:tag 0.1.0` létrehozza a `v0.1.0` címkét ezen a gépen (előtte ellenőrzi, hogy a verzió három szám, és nagyobb az előzőnél). A `git push origin v0.1.0` indítja a `.github/workflows/release.yml` folyamatot: az lefuttatja a CI ellenőrzéseit, megépíti a programot a három rendszerre, és közzéteszi a kiadást. Helyben a `bun run release:build 0.1.0 --only-host` csak a saját rendszerre épít, a `dist` mappába.

## Hol vannak az adatok

A `data/` mappában, YAML fájlokban:

- `data/endpoints/<csoport>/<név>.yaml`: egy fájl egy végpont
- `data/apps/<név>.yaml`: a vizsgált programok
- `data/repos.yaml`: a tárolók és a rögzített commitok
- `data/sources.yaml`: dokumentációs források
- `data/history.yaml`: a Történet oldal eseményei; mindegyikhez kell legalább egy forrás és olvasási dátum
- `data/fields/`: a válaszok mezőlistái, kitalált mintával
- `data/manual.yaml`, `data/corrections.yaml`: kézzel javított vagy kihagyott címek az importhoz
- `data/left-out.yaml`: ami nem végpont, indoklással
- `data/checked-calls.yaml`: kézzel ellenőrzött hívások, amelyeket a `collect evidence` nem ismer fel
- `data/excluded-sources.yaml`: fájlok, amelyekre az oldal nem hivatkozik
- `data/practice/`: a gyakorlószerver kitalált fiókjai, személyei, naptára és helyzetleírásai

Az oldal ebből épül, az `apps/site` mappában; a gyakorlószerver a `packages/server` csomagban él.

## Hiba jelentése

Ha valami téves vagy hiányzik, nyiss hibajegyet a tároló hibajegykezelőjében, vagy javítsd közvetlenül a megfelelő YAML fájlt, és küldj módosítási kérést. A teendőket a [CONTRIBUTING.md](CONTRIBUTING.md) írja le. Valódi személyes adatot ne írj sehová: se hibajegybe, se fájlba.

## Licenc

Az oldal kódja és szövege MIT licenc alatt áll (`LICENSE`). A vizsgált tárolók saját licencükkel rendelkeznek: belőlük csak tények (cím, módszer, fájl és sor) kerülnek át, kód és szöveg nem. A forrásoknak a licencét az `apps` és a `sources` adatfájlok tartalmazzák.
