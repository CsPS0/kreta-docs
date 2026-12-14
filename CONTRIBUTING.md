# Közreműködés

Az oldal szövege magyar, a kód, az azonosítók, a fájlnevek és az adatkulcsok angolok. Emojit sehová nem írunk.

## Egy adatfájl

Egy végpont egy fájl: `data/endpoints/<csoport>/<név>.yaml`. Rövid példa:

```yaml
id: mobile/sajat-ertekelesek
group: mobile
host: school
path: /ellenorzo/V3/Sajat/Ertekelesek
address: confirmed
title: Értékelések
summary: A bejelentkezett diák jegyei.
quirks: []
reviewed: false
verified: null
operations:
  - method: GET
    effect: read
    params: []
    errors: []
usage:
  - app: pelda-app
    method: GET
    state: called
    how: A `getGrades` függvény hívja.
    evidence:
      - file: lib/api/client.dart
        line: 120
sources: []
```

A szerkezetet a `packages/schema/src/types.ts` írja le, és a `bun run check` ellenőrzi. A sorrend és a kulcsok neve kötött.

## Állapotok és hatás

- `usage.state`: `called` (a kód meghívja), `defined-only` (megvan, de semmi nem hívja), `docs-only` (csak dokumentáció említi), `unchecked` (az import találta, még senki nem nézte meg).
- `operations.effect`: `read` (csak olvas), `write` (módosít vagy küld valamit), `unknown` (nem ismert). Ha bizonytalan vagy, `unknown`; ne tippelj.
- Ami nem ismert, azt hagyd üresen vagy `unknown`-ra: az oldal `Nem ismert`-et ír ki.

## Bizonyíték

- Minden hívásnak van `file` és `line` bizonyítéka a rögzített commitban (`data/repos.yaml`). A sornak magát a címet kell tartalmaznia; az ellenőrzés a `bun run collect evidence` paranccsal fut.
- Dokumentációra webcímmel (`url`, `readOn` dátummal) hivatkozz.
- A megbízhatóságot nem írjuk be: a függetlenül dolgozó forráscsaládok számából számolja az oldal. Ugyanannak a családnak két programja egy erősségnek számít.
- A `verified` csak akkor nem `null`, ha valaki saját fiókkal, dátummal ellenőrizte.

## Szabályok

- Nem másolunk szöveget, kódot vagy mintaválaszt licenc nélküli forrásból. A Firka és a tinta-naplo (CC BY-NC-SA) is csak tényforrás. Saját szavaiddal írj.
- Nem írunk valódi személyre vonatkozó adatot: se nevet, se jegyet, se azonosítót, se jelszót, se tokent. A mintaértékek kitaláltak.
- Valódi iskolakód nem kerül be, csak közismert példa (például `klik123`).
- Az `data/excluded-sources.yaml` azokat a fájlokat sorolja fel, amelyekre nem hivatkozunk (belépési adat, captcha-megoldó kód, valódi személy tesztadatai). Ilyen fájlt nem olvasunk, nem linkelünk és nem használunk bizonyítéknak. Az indoklás nem idéz értéket.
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

A CI (`.github/workflows/ci.yml`) ugyanezt futtatja, titok és hálózati hozzáférés nélkül a KRÉTA felé. A letöltött tárolókat igénylő tesztek a `.cache` nélkül kihagyják magukat.

## Commit

Conventional Commits: `feat:`, `fix(data):`, `docs:`, `ci:`. A leírás rövid, MI-szerzőséget nem jelölünk.
