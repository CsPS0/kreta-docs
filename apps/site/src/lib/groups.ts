import type { Endpoint, Group } from "@kreta-docs/schema";

type About = {
  name: string;
  about: string;
  /** How a call shows who is signed in. Only where the code of two projects that do not share theirs does it this way. */
  login?: {
    text: string;
    /** Endpoints of the group that are part of signing in, or work without it, or where it is not certain. */
    except?: readonly string[];
  };
};

const TOKEN = "Ebben a csoportban a kliensek a bejelentkezéskor kapott tokent küldik a kéréssel, az `Authorization: Bearer {token}` fejlécben";

/** Names and one-sentence descriptions of the endpoint groups, in the order the site shows them. */
export const GROUPS: Record<Group, About> = {
  mobile: {
    name: "Mobil API",
    about: "Értékelések, órarend, mulasztások és házi feladatok a tanuló és a szülő szemével.",
    login: {
      text: `${TOKEN}, és mellette egy \`apiKey\` fejlécet is. Ez minden kliensben ugyanaz a kulcs, a nyilvános klienskódokban megtalálható; az oldal nem írja ki. Hogy a Kréta megköveteli-e, nem biztos: a Tinta kódja szerint egy 2026. október 31-i próbán nélküle is válaszolt, de a Tinta alapból ott is elküldi. A gyakorlószerver nem nézi.`,
    },
  },
  idp: { name: "Bejelentkezés", about: "Belépés, kétfaktoros belépés, token és kijelentkezés." },
  eadmin: {
    name: "Üzenetek és ügyintézés",
    about: "Üzenetek, címzettek, csatolmányok és ügyek.",
    login: {
      text: "Ebben a csoportban a bejelentkezéskor kapott tokent használó kliensek az `Authorization: Bearer {token}` fejlécet küldik a kéréssel, a böngészős bejelentkezést használók pedig a `bff` sütit és az `X-CSRF: 1` fejlécet.",
      except: ["eadmin/status"],
    },
  },
  "eadmin-web": {
    name: "Ügyintézés (web)",
    about: "Az ügyintézés böngészős felületének címei.",
    login: {
      text: "Ebben a csoportban a kliensek a böngészős bejelentkezés `bff` sütijét és az `X-CSRF: 1` fejlécet küldik a kéréssel.",
      except: ["eadmin-web/adatbekeresek", "eadmin-web/api-signin-oidc", "eadmin-web/login", "eadmin-web/uzenetek"],
    },
  },
  files: { name: "Fájlok", about: "Csatolt fájlok feltöltése és letöltése." },
  dkt: {
    name: "DKT közös",
    about: "A Digitális Kollaborációs Tér belépése és munkaterei.",
    login: { text: `${TOKEN}, ugyanazzal, amellyel a mobil API-t hívják; a Grafit és a KRETÉN Desktop egy szinkronban kéri a kettőt.` },
  },
  "dkt-mobil": {
    name: "DKT mobil",
    about: "Házi feladatok, órai feladatok és beadásuk a mobilalkalmazásból.",
    login: { text: `${TOKEN}, és mellette az \`apiKey\` fejlécet, mint a mobil API-nál; a Kréta API C# könyvtára így hívja.` },
  },
  "dkt-web": {
    name: "DKT web",
    about: "Feladatok, tananyagok és üzenőfalak a böngészős felületről.",
    login: {
      text: `${TOKEN}. Ha a DKT beállítása BFF módot ír elő, a webkreta token helyett a munkamenet sütijét küldi.`,
      except: ["dkt-web/assets-config-config-deploy-json", "dkt-web/intezmenyek-bff-user-login", "dkt-web/sso"],
    },
  },
  teacher: {
    name: "Tanári API",
    about: "Óranaplózás, osztályok, értékelés és tanmenet a tanár szemével.",
    login: { text: `${TOKEN}.` },
  },
  web: {
    name: "Webes napló",
    about: "A böngészős napló oldalai és táblázatai.",
    login: {
      text: "Ebben a csoportban a kliensek a böngészős bejelentkezés `kreta.application` sütijét küldik a kéréssel.",
      except: ["web/adminisztracio-elfelejtettjelszo", "web/adminisztracio-login", "web/adminisztracio-login-logincheck"],
    },
  },
  global: { name: "Közös szolgáltatások", about: "Intézménykereső és feliratkozás értesítésekre." },
  config: { name: "Beállításfájlok", about: "Fájlok, amelyeket az alkalmazások beállításként olvasnak." },
  legacy: {
    name: "Régi API",
    about: "Korábbi címek, főleg régebbi alkalmazások kódjából.",
    login: { text: `${TOKEN}.`, except: ["legacy/idp-api-v1-token"] },
  },
};

export const GROUP_ORDER = Object.keys(GROUPS) as Group[];

/** The groups the practice server answers in. Here and not in practice.ts, which reads files and cannot go to the browser. */
export const PRACTICE_GROUPS: ReadonlySet<Group> = new Set<Group>(["idp", "mobile", "eadmin", "global", "config"]);

/** The sentence about signing in that holds for this endpoint, if there is one. */
export function loginOf({ id, group }: Pick<Endpoint, "id" | "group">): string | undefined {
  const { login } = GROUPS[group];
  return login?.except?.includes(id) ? undefined : login?.text;
}
