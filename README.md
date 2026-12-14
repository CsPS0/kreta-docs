# kreta-docs

Magyar nyelvű, statikus referenciaoldal a KRÉTA iskolai rendszer nem hivatalos, ismert végpontjairól: melyik cím mire való, milyen paramétert vár, mit ad vissza, és melyik nyílt forrású program hívja meg.

Nem hivatalos oldal. Nincs kapcsolatban a KRÉTA üzemeltetőivel. Az oldal nem tárol és nem közvetít KRÉTA-adatot: nem kér bejelentkezést, nem hív KRÉTA-szervert, nincs benne követés, fiók vagy süti.

## Honnan származnak az adatok

Minden állítás mellett ott van, hogy melyik nyílt forrású program melyik fájljának melyik sorában látszik (rögzített commit mellett), vagy melyik dokumentáció írja. Amit senki nem erősít meg, azt az oldal így jelzi: `Nem ismert`. A megbízhatóság a függetlenül dolgozó forráscsaládok számából jön, nem becslésből.

## Futtatás

Kell hozzá a [bun](https://bun.sh) 1.4.5 (lásd `.bun-version`) és a Node.

```
bun install
bun run dev          # fejlesztői szerver
bun run build        # statikus oldal az apps/site/out mappába
bun test             # tesztek
bun run typecheck    # típusellenőrzés
bun run lint         # kódellenőrzés
bun run check        # az adatfájlok ellenőrzése
bun run check --complete   # a teljesség ellenőrzése is
```

A letöltött tárolók a `.cache` mappába kerülnek (nincs a gitben), és csak olvassuk őket: semmit nem telepítünk, építünk vagy futtatunk belőlük.

```
bun run collect fetch --only <tároló>    # egy tároló letöltése a rögzített commitra
bun run collect evidence                 # a bizonyíték-sorok ellenőrzése
bun run collect report --only <tároló>   # mi változott a tárolók legújabb kódjában
```

A `report` parancs csak kiír: új címeket, már nem található címeket és elmozdult sorokat. A `data/` mappához nem nyúl, és a rögzített letöltésekhez sem (a legújabb kód a `.cache/newest` mappába kerül).

## Hol vannak az adatok

A `data/` mappában, YAML fájlokban:

- `data/endpoints/<csoport>/<név>.yaml`: egy fájl egy végpont
- `data/apps/<név>.yaml`: a vizsgált programok
- `data/repos.yaml`: a tárolók és a rögzített commitok
- `data/sources.yaml`: dokumentációs források
- `data/left-out.yaml`: ami nem végpont, indoklással
- `data/excluded-sources.yaml`: fájlok, amelyekre nem hivatkozunk

Az oldal ebből épül, az `apps/site` mappában.

## Hiba jelentése

Ha valami téves vagy hiányzik, nyiss hibajegyet a tároló hibajegykezelőjében, vagy javítsd közvetlenül a megfelelő YAML fájlt, és küldj módosítási kérést. A teendőket a [CONTRIBUTING.md](CONTRIBUTING.md) írja le. Valódi személyes adatot ne írj sehová: se hibajegybe, se fájlba.

## Licenc

Az oldal kódja és szövege MIT licenc alatt áll (`LICENSE`). A vizsgált tárolók saját licencükkel rendelkeznek: belőlük csak tényeket (cím, módszer, fájl és sor) veszünk át, kódot és szöveget nem másolunk. A forrásoknak a licencét az `apps` és a `sources` adatfájlok tartalmazzák.

## Kapcsolódó

A [Pala](https://github.com/CsPS0/pala) ugyanattól a szerzőtől van.
