# Biztonsági hibák jelzése

## Hová

Biztonsági hibát ne nyilvános hibajegyben jelezz. A tároló Security fülén a „Report a vulnerability” gombbal privát jelentést küldhetsz, amelyet csak a karbantartó lát. Ha ez nem érhető el, nyiss egy hibajegyet a hiba részletei nélkül, és kérj más elérhetőséget.

## Mi tartozik ide

- a weboldal (`apps/site`);
- a gyakorlószerver (`packages/server`);
- a saját fiókos eszköz és az ellenőrzés (`packages/real`), különösen ha belépési kódot, tokent vagy valódi adatot írhat ki, menthet el vagy küldhet tovább;
- a letölthető program és a kiadási folyamat (`scripts/release`, `.github/workflows`).

A támogatott változat mindig a legutóbbi kiadás és a `main` ág.

## Mi nem tartozik ide

A Kréta saját hibái. Ezt az oldalt nem a Kréta üzemeltetője készíti, és ezeket nem tudja kijavítani: a Kréta hibáját a Kréta üzemeltetőjének jelezd.

## Mit ne küldj

Valódi jelszót, tokent, belépés végén kapott címet (`code=`), iskolakódot, nevet vagy más valódi adatot ne tegyél a jelentésbe, a sajátodat sem. A hiba bemutatásához a gyakorlószerver kitalált adatai elegendők. Ne próbáld ki a hibát a Kréta szerverein, és ne más fiókján.

## Mi történik utána

A jelentést a karbantartó elolvassa, és a jelentésben válaszol. A javítás után a hiba leírása a jelentővel egyeztetve nyilvános lehet.
