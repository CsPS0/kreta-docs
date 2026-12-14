import type { Group } from "@kreta-docs/schema";

/** Names and one-sentence descriptions of the endpoint groups, in the order the site shows them. */
export const GROUPS: Record<Group, { name: string; about: string }> = {
  mobile: { name: "Mobil API", about: "Értékelések, órarend, mulasztások és házi feladatok a tanuló és a szülő szemével." },
  idp: { name: "Bejelentkezés", about: "Belépés, kétlépcsős azonosítás, token és kijelentkezés." },
  eadmin: { name: "Üzenetek és ügyintézés", about: "Üzenetek, címzettek, csatolmányok és ügyek." },
  "eadmin-web": { name: "Ügyintézés (web)", about: "Az ügyintézés böngészős felületének címei." },
  files: { name: "Fájlok", about: "Csatolt fájlok feltöltése és letöltése." },
  dkt: { name: "DKT közös", about: "A Digitális Kollaborációs Tér belépése és munkaterei." },
  "dkt-mobil": { name: "DKT mobil", about: "Házi feladatok, órai feladatok és beadásuk a mobilalkalmazásból." },
  "dkt-web": { name: "DKT web", about: "Feladatok, tananyagok és üzenőfalak a böngészős felületről." },
  teacher: { name: "Tanári API", about: "Óranaplózás, osztályok, értékelés és tanmenet a tanár szemével." },
  web: { name: "Webes napló", about: "A böngészős napló oldalai és táblázatai." },
  global: { name: "Közös szolgáltatások", about: "Intézménykereső és feliratkozás értesítésekre." },
  config: { name: "Beállításfájlok", about: "Fájlok, amelyeket az alkalmazások beállításként olvasnak." },
  legacy: { name: "Régi API", about: "Korábbi címek, főleg régebbi alkalmazások kódjából." },
};

export const GROUP_ORDER = Object.keys(GROUPS) as Group[];
