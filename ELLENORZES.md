# Ellenőrzés valódi fiókkal: 2026. december 19.

Ez a lap azt írja le, mit vetett össze eddig a `bun run real:check` (és a `--egy-forras` kapcsoló) egy valódi Kréta-fiók válaszával, és mi maradt ki. A többi végpont ellenőrzése a közösségre vár: a lépéseket a [CONTRIBUTING.md](CONTRIBUTING.md#ellenőrzés-saját-fiókkal) „Ellenőrzés saját fiókkal” része írja le.

## A futás

- Egy tanulói fiók, egy iskola. Gondviselői, tanári vagy más fióktípussal még senki nem futtatta.
- Az eszköz csak a mobil, az e-ügyintézési és a DKT mobil csoport `GET` végpontjait hívja, és csak azokat, amelyeknek a címe megerősített.
- A jelentés nem tartalmaz értéket, nevet, azonosítót vagy iskolakódot, csak végpontokat, mezőneveket és típusokat. Ez a lap abból készült.
- Az oldalon 376 végpont van. A futás 92 végpontot vett sorra, ebből 33 válaszolt sikeresen (200), és 22 válaszában volt összevethető adat.

| Eredmény | Végpont |
|---|---|
| Egyezik a leírással | 18 |
| Eltér a leírástól | 4 |
| Üres lista, nincs mit összevetni | 11 |
| A Kréta elutasította vagy hibát adott | 21 |
| Kihagyva | 38 |

## Egyezik (18)

Ezek a végpontok az oldalon „ellenőrzött” jelzést kaptak (`verified: { date: 2026-12-19, accounts: 1 }`). Egy fiók egy válasza nem bizonyítja, hogy minden iskolában és minden fióknál így válaszolnak.

| Végpont | Cím |
|---|---|
| `eadmin/adatszotarak-cimzetttipusok` | `/api/v1/adatszotarak/cimzetttipusok` |
| `eadmin/adatszotarak-kerelemtipusok` | `/api/v1/adatszotarak/kerelemtipusok` |
| `eadmin/adatszotarak-tmgiigazolastipusok` | `/api/v1/adatszotarak/tmgiigazolastipusok` |
| `eadmin/kommunikacio-adatbekerok-kitolto` | `/api/v1/kommunikacio/adatbekerok/kitolto` |
| `eadmin/kommunikacio-postaladaelemek-beerkezett` | `/api/v1/kommunikacio/postaladaelemek/beerkezett` |
| `eadmin/kommunikacio-postaladaelemek-sajat` | `/api/v1/kommunikacio/postaladaelemek/sajat` |
| `eadmin/status` | `/api/v1/status` |
| `mobile/sajat-bejelentettszamonkeresek` | `/ellenorzo/v3/sajat/BejelentettSzamonkeresek` |
| `mobile/sajat-ertekelesek` | `/ellenorzo/v3/sajat/Ertekelesek` |
| `mobile/sajat-ertekelesek-bizonyitvany` | `/ellenorzo/v3/sajat/Ertekelesek/Bizonyitvany` |
| `mobile/sajat-ertekelesek-nembizonyitvany` | `/ellenorzo/v3/sajat/Ertekelesek/NemBizonyitvany` |
| `mobile/sajat-intezmenyek` | `/ellenorzo/V3/Sajat/Intezmenyek` |
| `mobile/sajat-intezmenyek-hetirendek-orarendi` | `/ellenorzo/v3/sajat/Intezmenyek/Hetirendek/Orarendi` |
| `mobile/sajat-intezmenyek-tanevrendjeelemek` | `/ellenorzo/v3/sajat/Intezmenyek/TanevRendjeElemek` |
| `mobile/sajat-napiertesitesosszefoglalo` | `/ellenorzo/v3/sajat/NapiErtesitesOsszefoglalo` |
| `mobile/sajat-orarendelem` | `/ellenorzo/v3/sajat/OrarendElem` |
| `mobile/sajat-orarendelemek` | `/ellenorzo/v3/sajat/OrarendElemek` |
| `mobile/sajat-osztalycsoportok` | `/ellenorzo/v3/sajat/OsztalyCsoportok` |

## Eltér (4)

A válaszban olyan kulcs is volt, amelynek a nevét a jelentés nem írja ki. A jelentés csak a legalább kétszavas, mezőnévnek látszó kulcsokat nevezi meg, mert egyetlen szó vezetéknév, egy betűvel kezdődő szám pedig azonosító is lehet. Öt vagy több ilyen kulcs egy objektumban többnyire azonosítókkal kulcsolt szótárat jelent. A leírt mezők egyeztek. Egy másik futás vagy egy forrás, amely ezeket a kulcsokat ismeri, kiderítheti, mik ezek.

| Végpont | Cím | Eltérés |
|---|---|---|
| `eadmin/ugy-aktualisintezmenyadatok` | `/api/v1/ugy/aktualisIntezmenyAdatok` | öt vagy több név nélküli kulcs |
| `mobile/sajat-elerhetoseg` | `/ellenorzo/v3/sajat/Elerhetoseg` | egy név nélküli kulcs |
| `mobile/sajat-igazolasok` | `/ellenorzo/v3/sajat/Igazolasok` | egy név nélküli kulcs a lista elemeiben |
| `mobile/sajat-tanuloadatlap` | `/ellenorzo/v3/sajat/TanuloAdatlap` | egy név nélküli kulcs |

Az első futás eltérései közül hét mező bekerült a leírásba (`uzenet.statusz` nem kötelező; új mezők: `TeljesNev`, `IsDiakRogzithetHaziFeladatot`, `IsElerhetosegSzerkesztheto`, `IsEmailMegerositve`, `HaziFeladatUids`, `HozzaferesiProfil`), ezért a második futásban ezek a végpontok már egyeztek.

## Üres lista (11)

A válasz üres lista volt, ezért nincs mit összevetni: bármilyen leírással egyezne. Olyan fiók kell hozzájuk, amelynél ezekben van adat.

| Végpont | Cím |
|---|---|
| `eadmin/belepteto-kartyaesemenyek-sajat` | `/api/v1/belepteto/kartyaesemenyek/sajat` |
| `eadmin/kommunikacio-cimezhetotipusok` | `/api/v1/kommunikacio/cimezhetotipusok` |
| `eadmin/kommunikacio-postaladaelemek-elkuldott` | `/api/v1/kommunikacio/postaladaelemek/elkuldott` |
| `eadmin/kommunikacio-postaladaelemek-torolt` | `/api/v1/kommunikacio/postaladaelemek/torolt` |
| `mobile/documents-digitalisbizonyitvanyok` | `/ellenorzo/V3/documents/digitalisbizonyitvanyok` |
| `mobile/lep-eloadasok` | `/ellenorzo/v3/Lep/Eloadasok` |
| `mobile/nep-programok` | `/ellenorzo/V3/Nep/Programok` |
| `mobile/sajat-faliujsagelemek` | `/ellenorzo/v3/sajat/FaliujsagElemek` |
| `mobile/sajat-feljegyzesek` | `/ellenorzo/v3/sajat/Feljegyzesek` |
| `mobile/sajat-hazifeladatok` | `/ellenorzo/v3/sajat/HaziFeladatok` |
| `mobile/sajat-mulasztasok` | `/ellenorzo/v3/sajat/Mulasztasok` |

## Elutasítva vagy hiba (21)

A 403 többnyire azt jelenti, hogy a végpont nem tanulói fióknak szól. A 400 és az 500 oka nem ismert: lehet, hogy hiányzó paraméter, lehet, hogy az iskolánál nincs bekapcsolva a modul. Ezekről az adatok még nem mondanak semmit.

| Végpont | Cím | Válasz |
|---|---|---|
| `dkt-mobil/intezmenyek-gondviselok-jogositvany-kepzesjelentkezes` | `/dktapi/mobil/intezmenyek/gondviselok/jogositvany/kepzesjelentkezes` | 403 |
| `eadmin/kommunikacio-osztalyok-cimezheto` | `/api/v1/kommunikacio/osztalyok/cimezheto` | 403 |
| `eadmin/kommunikacio-szmkkepviselok-cimezheto` | `/api/v1/kommunikacio/szmkkepviselok/cimezheto` | 403 |
| `eadmin/kommunikacio-tanoraicsoportok-cimezheto` | `/api/v1/kommunikacio/tanoraicsoportok/cimezheto` | 403 |
| `eadmin/kreta-alkalmazottak-adminisztrator` | `/api/v1/kreta/alkalmazottak/adminisztrator` | 403 |
| `eadmin/kreta-alkalmazottak-igazgatosag` | `/api/v1/kreta/alkalmazottak/igazgatosag` | 403 |
| `eadmin/kreta-alkalmazottak-oszalyfonok` | `/api/v1/kreta/alkalmazottak/oszalyfonok` | 403 |
| `eadmin/kreta-alkalmazottak-tanar` | `/api/v1/kreta/alkalmazottak/tanar` | 403 |
| `eadmin/kreta-gyerekemadatok` | `/api/v1/kreta/gyerekemadatok` | 403 |
| `eadmin/ugy-kerelmek` | `/api/v1/ugy/kerelmek` | 403 |
| `mobile/felhasznalok-alkalmazottak-tanarok-osztalyfonokok` | `/ellenorzo/v3/felhasznalok/Alkalmazottak/Tanarok/Osztalyfonokok` | 500 |
| `mobile/intezmenyek-hetirendek-orarendi` | `/ellenorzo/v3/Intezmenyek/Hetirendek/Orarendi` | 403 |
| `mobile/intezmenyek-tanevrendjeelemek` | `/ellenorzo/v3/Intezmenyek/TanevRendjeElemek` | 403 |
| `mobile/pedter-kerdoivek` | `/ellenorzo/V3/Pedter/Kerdoivek` | 400 |
| `mobile/sajat-ertekelesek-atlagok-tantargyiatlagok` | `/ellenorzo/v3/sajat/Ertekelesek/Atlagok/TantargyiAtlagok` | 500 |
| `mobile/sajat-fogadoorak` | `/ellenorzo/v3/sajat/Fogadoorak` | 403 |
| `mobile/sajat-gondviseloadatlap` | `/ellenorzo/v3/sajat/GondviseloAdatlap` | 403 |
| `mobile/sajat-intezmenyek-tanevrendje` | `/ellenorzo/V3/Sajat/Intezmenyek/TanevRendje` | 403 |
| `mobile/sajat-tanszercsomag` | `/ellenorzo/v3/Sajat/Tanszercsomag` | 400 |
| `mobile/sajat-tanuloadatlap-tovabbiadatok` | `/ellenorzo/v3/sajat/TanuloAdatlap/TovabbiAdatok` | 403 |
| `mobile/targyieszkoz-regisztracio` | `/ellenorzo/v3/TargyiEszkoz/Regisztracio` | 403 |

## Kihagyva (38)

| Ok | Végpont |
|---|---|
| Nincs leírt válasz, nincs mihez mérni | 18 |
| A címben azonosító van, és nincs válasz, amelyből venni lehetne | 17 |
| Az azonosítót adó végpont nem volt ellenőrizhető | 2 |
| Az azonosítót adó végpont üres listát adott | 1 |

| Végpont | Cím | Ok |
|---|---|---|
| `dkt-mobil/intezmenyek-gondviselok-jogositvany-kepzesjelentkezes-elerheto` | `/dktapi/mobil/intezmenyek/gondviselok/jogositvany/kepzesjelentkezes/elerheto` | nincs leírt válasz |
| `dkt-mobil/intezmenyek-gondviselok-jogositvany-modul-aktiv` | `/dktapi/mobil/intezmenyek/gondviselok/jogositvany/modul/aktiv` | nincs leírt válasz |
| `dkt-mobil/intezmenyek-tanulok-jogositvany-modul-aktiv` | `/dktapi/mobil/intezmenyek/tanulok/jogositvany/modul/aktiv` | nincs leírt válasz |
| `dkt-mobil/intezmenyek-tanulok-orak-hazifeladatok-beadasok-id-fajlok` | `/dktapi/mobil/intezmenyek/tanulok/orak/hazifeladatok/beadasok/{}/fajlok` | nincs forrás az azonosítóhoz |
| `dkt-mobil/intezmenyek-tanulok-orak-hazifeladatok-beadasok-id-fajlok-id-url` | `/dktapi/mobil/intezmenyek/tanulok/orak/hazifeladatok/beadasok/{}/fajlok/{}/url` | nincs leírt válasz |
| `dkt-mobil/intezmenyek-tanulok-orak-nyelvifeladatok-groupok-id-beadas` | `/dktapi/mobil/intezmenyek/tanulok/orak/nyelvifeladatok/groupok/{}/beadas` | nincs forrás az azonosítóhoz |
| `dkt-mobil/intezmenyek-tanulok-orak-nyelvifeladatok-id` | `/dktapi/mobil/intezmenyek/tanulok/orak/nyelvifeladatok/{}` | nincs forrás az azonosítóhoz |
| `dkt-mobil/intezmenyek-tanulok-orak-oraifeladatok-beadasok-id-fajlok` | `/dktapi/mobil/intezmenyek/tanulok/orak/oraifeladatok/beadasok/{}/fajlok` | nincs forrás az azonosítóhoz |
| `dkt-mobil/intezmenyek-tanulok-orak-oraifeladatok-beadasok-id-fajlok-id-url` | `/dktapi/mobil/intezmenyek/tanulok/orak/oraifeladatok/beadasok/{}/fajlok/{}/url` | nincs leírt válasz |
| `dkt-mobil/intezmenyek-tanulok-orak-oraifeladatok-groupok-id` | `/dktapi/mobil/intezmenyek/tanulok/orak/oraifeladatok/groupok/{}` | nincs forrás az azonosítóhoz |
| `dkt-mobil/intezmenyek-tanulok-orak-oraifeladatok-id` | `/dktapi/mobil/intezmenyek/tanulok/orak/oraifeladatok/{}` | nincs forrás az azonosítóhoz |
| `dkt-mobil/intezmenyek-tanulok-orak-oraifeladatok-id-fajlok` | `/dktapi/mobil/intezmenyek/tanulok/orak/oraifeladatok/{}/fajlok` | nincs forrás az azonosítóhoz |
| `dkt-mobil/intezmenyek-tanulok-orak-oraifeladatok-id-fajlok-id-url` | `/dktapi/mobil/intezmenyek/tanulok/orak/oraifeladatok/{}/fajlok/{}/url` | nincs leírt válasz |
| `eadmin/dokumentumok-hatarozatok-id` | `/api/v1/dokumentumok/hatarozatok/{}` | nincs leírt válasz |
| `eadmin/dokumentumok-kerelmek-id` | `/api/v1/dokumentumok/kerelmek/{}` | nincs leírt válasz |
| `eadmin/dokumentumok-uzenetek-id` | `/api/v1/dokumentumok/uzenetek/{}` | nincs leírt válasz |
| `eadmin/intezmenyek-sajat-modulok` | `/api/v1/intezmenyek/sajat/modulok` | nincs leírt válasz |
| `eadmin/kreta-gondviselok-osztaly-id` | `/api/v1/kreta/gondviselok/osztaly/{}` | nincs forrás az azonosítóhoz |
| `eadmin/kreta-gondviselok-tanoraicsoport-id` | `/api/v1/kreta/gondviselok/tanoraicsoport/{}` | nincs forrás az azonosítóhoz |
| `eadmin/kreta-tanulok-osztalyok-id` | `/api/v1/kreta/tanulok/osztalyok/{}` | nincs forrás az azonosítóhoz |
| `eadmin/kreta-tanulok-tanoraicsoportok-id` | `/api/v1/kreta/tanulok/tanoraicsoportok/{}` | nincs forrás az azonosítóhoz |
| `eadmin/ugy-alkalmazott-id-id` | `/api/v1/ugy/alkalmazott/{}/{}` | nincs forrás az azonosítóhoz |
| `eadmin/ugy-kerelmek-id` | `/api/v1/ugy/kerelmek/{}` | nincs forrás az azonosítóhoz |
| `mobile/documents-digitalisbizonyitvanyok-id-file` | `/ellenorzo/V3/documents/digitalisbizonyitvanyok/{}/file` | nincs leírt válasz |
| `mobile/gondviselo-istorvenyeskepviselo` | `/ellenorzo/v3/Gondviselo/IsTorvenyesKepviselo` | nincs leírt válasz |
| `mobile/sajat-bejelentettszamonkeresek-id` | `/ellenorzo/v3/sajat/BejelentettSzamonkeresek/{}` | nincs forrás az azonosítóhoz |
| `mobile/sajat-csatolmany-id` | `/ellenorzo/v3/sajat/Csatolmany/{}` | nincs leírt válasz |
| `mobile/sajat-ertekelesek-atlagok-osztalyatlagok` | `/ellenorzo/v3/sajat/Ertekelesek/Atlagok/OsztalyAtlagok` | a forrás nem volt ellenőrizhető |
| `mobile/sajat-ertekelesek-id` | `/ellenorzo/v3/sajat/Ertekelesek/{}` | nincs forrás az azonosítóhoz |
| `mobile/sajat-feljegyzesek-id` | `/ellenorzo/v3/sajat/Feljegyzesek/{}` | nincs forrás az azonosítóhoz |
| `mobile/sajat-fogadoorak-id` | `/ellenorzo/v3/sajat/Fogadoorak/{}` | a forrás nem volt ellenőrizhető |
| `mobile/sajat-hazifeladatok-csatolmanyok-id` | `/ellenorzo/V3/Sajat/HaziFeladatok/Csatolmanyok/{}` | nincs leírt válasz |
| `mobile/sajat-hazifeladatok-id` | `/ellenorzo/v3/sajat/HaziFeladatok/{}` | üres a forrás válasza |
| `mobile/sajat-mulasztasok-id` | `/ellenorzo/v3/sajat/Mulasztasok/{}` | nincs forrás az azonosítóhoz |
| `mobile/sajat-rendszeruzenetek` | `/ellenorzo/v3/sajat/Rendszeruzenetek` | nincs leírt válasz |
| `mobile/targyieszkoz-iseszkozkiosztva` | `/ellenorzo/v3/TargyiEszkoz/IsEszkozKiosztva` | nincs leírt válasz |
| `mobile/targyieszkoz-isregisztracioengedelyezett` | `/ellenorzo/v3/TargyiEszkoz/IsRegisztracioEngedelyezett` | nincs leírt válasz |
| `mobile/targyieszkoz-isregisztralt` | `/ellenorzo/v3/TargyiEszkoz/IsRegisztralt` | nincs leírt válasz |

## Amit az eszköz nem hív

A többi csoport végpontjait az eszköz nem hívja: config (2), dkt (1), dkt-web (49), eadmin-web (11), global (12), idp (14), legacy (25), teacher (40), web (93). Ezekhez más belépés vagy más kliens kell, vagy módosítanak valamit, ezért kézzel, saját felelősségre lehet csak kipróbálni őket. Az író (`POST`, `PUT`, `DELETE`) végpontokat az eszköz sehol nem hívja.
