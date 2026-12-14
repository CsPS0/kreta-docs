import type { Group } from "@kreta-docs/schema";

export type Candidate = {
  group: Group;
  host: string;
  path: string;
  address: "confirmed" | "assumed";
};

/**
 * The /tanulok/... paths are the teacher API in teacher clients and the DKT web API
 * in every other client. Keys are owner/name; the lookup ignores case.
 */
const TANULOK_GROUP_BY_REPO: Record<string, Group> = {
  "blazsmaster/kreta.js": "teacher",
  "Kreta-plus/Weboldal": "teacher",
};
const TANULOK_DEFAULT: Group = "dkt-web";

const tanulokGroup = (repo: string): Group => {
  const wanted = repo.toLowerCase();
  for (const [name, group] of Object.entries(TANULOK_GROUP_BY_REPO)) {
    if (name.toLowerCase() === wanted) return group;
  }
  return TANULOK_DEFAULT;
};

/** Host labels that are services, not a school's own address. */
const SERVICE_LABELS = /^(idp|eugyintezes|files|intezmenykereso|kretadktapi|kretaglobalapi|kretaglobalmobileapi2?|kretamobile)/;

/** The DKT entry point where kreta-tui and radir ask for the base address (bff/url). */
const DKT_ENTRY_HOST = "kretadktapi-kk.e-kreta.hu";

const SCHOOL_HOST = /^(\{\}|[^.{}]+)\.e-?kreta\.hu$/;

const sameHost = (written: string, host: string): boolean => {
  const plain = (h: string) => h.toLowerCase().replace(/e-kreta\.hu$/, "ekreta.hu");
  if (host === "school") return SCHOOL_HOST.test(written) && !SERVICE_LABELS.test(written);
  return plain(written) === plain(host);
};

const PLACEHOLDERS = /\$\{[^}]*\}?|\$[a-z_][\p{L}\p{N}_]*(\([^)]*\))?|\{[^}/]*\}?|%s|<[^>/]*>?/giu;

/**
 * Turns an address as found in source code into a group, host and path.
 * The path keeps its letter case; variables and numbers become {}. The address is
 * "assumed" when the host or a path prefix comes from a rule instead of the text.
 */
export function canonical(raw: string, repo: string): Candidate | null {
  if (/^nonce/i.test(raw)) return null;
  const s = raw.split("?")[0]!.trim().replace(/[.,;:\]|*\\]+$/, "").replace(PLACEHOLDERS, "{}");

  let written = "";
  let rest = s;
  const url = /^https?:?\/{1,2}([^/]*)(.*)$/i.exec(s);
  const bare = /^((?:[a-z0-9.\-{}]*e-?kreta\.hu)|kretamobile\.blob\.core\.windows\.net|(?:eugyintezes|idp)(?=\/)|[a-z0-9.\-]+:\d+(?=\/))(\/.*)?$/i.exec(s);
  if (url) {
    written = url[1]!.toLowerCase();
    rest = url[2]!;
  } else if (bare) {
    const label = bare[1]!.toLowerCase();
    written = label === "eugyintezes" || label === "idp" ? `${label}.e-kreta.hu` : label;
    rest = bare[2] ?? "";
  }

  let l = "/" + rest.replace(/^\/+|\/+$/g, "");
  l = l.replace(/\/(\d+|fo1(-1)?|h2|0000?)(?=\/|$)/gi, "/{}");
  l = l.replace(/\{\}[^/]*/g, "{}");
  l = l.replace(/(?<=[a-z])\{\}$/i, "");

  const low = () => l.toLowerCase();
  const done = (group: Group, host: string, path: string, added = false): Candidate => ({
    group, host, path, address: !added && written !== "" && sameHost(written, host) ? "confirmed" : "assumed",
  });

  if (l.includes("…") || low().endsWith("/x") || low().includes("/idk")) return null;

  if (written.includes("kretamobile.blob")) {
    return l.length > 1 ? done("config", "kretamobile.blob.core.windows.net", l) : null;
  }

  if (written.includes("intezmenykereso") || /^\/instituteselector/i.test(l)) {
    if (l.length <= 1) return null;
    const selector = /\/instituteselector/i.exec(l);
    return done("global", "intezmenykereso.e-kreta.hu", selector ? `${selector[0]}/{}` : l);
  }

  if (written.includes("kretaglobalapi")) {
    return l.length > 1 ? done("global", "kretaglobalapi.e-kreta.hu", l) : null;
  }

  if (written.includes("kretaglobalmobileapi") || /^\/api\/v[123]\/(institute|registration)/i.test(l)) {
    return /institute|registration/i.test(l) ? done("global", "kretaglobalmobileapi2.ekreta.hu", l) : null;
  }

  if (
    /^\/(connect\/|nonce|account\/|logininstitute|\.well-known|home\/error)/i.test(l) &&
    (written.startsWith("idp") || /^\/(connect\/|nonce)/i.test(l))
  ) {
    l = l.replace(/\[\^$/, "").replace(/%3f/gi, "");
    if (l.toLowerCase().includes("-en")) return null;
    if (/^\/connect\/authorize\/callback/i.test(l)) return done("idp", "idp.e-kreta.hu", "/connect/authorize/callback");
    return done("idp", "idp.e-kreta.hu", l.replace(/(callback|token|authorize).*/i, "$1"));
  }

  const legacyToken = /^\/idp\/api\/v1\/token/i.exec(l);
  if (legacyToken) return done("legacy", "school", legacyToken[0]);

  if (/\/integration-kretamobile-api\/v\d\/\{\}$/i.test(l)) return null; // a base with a variable: it builds the others
  if (low().includes("integration-kretamobile-api")) {
    return done("legacy", "eugyintezes.e-kreta.hu", l.replace(/^.*(integration-kretamobile-api)/i, "/$1"));
  }

  if (/\/mapi\/api\/v\d\/\{\}$/i.test(l)) return null; // a base with a variable: it builds the others
  if (low().includes("/mapi/api/v1/")) return done("legacy", "school", l.slice(low().indexOf("/mapi")));

  if (/^\/api\/bff/i.test(l) || low() === "/api/signin-oidc") return done("eadmin-web", "eugyintezes.e-kreta.hu", l);

  const mobile =
    /^((?:\/ellenorzo)?\/v3)?\/(sajat\/(?!tanevek$|tanulo$|modulok$|sent$|biztons|igazolasok$)[a-z].*|(?:lep|nep|pedter|targyieszkoz|bejelentes|felhasznalok|profil|documents)\/.*)$/i.exec(l);
  if (mobile) {
    const second = mobile[2]!.split("/")[1];
    if (second === "{}") return null;
    return mobile[1]?.toLowerCase() === "/ellenorzo/v3" ? done("mobile", "school", l) : done("mobile", "school", `/ellenorzo/v3/${mobile[2]}`, true);
  }

  if (/^\/ertekelesek\/atlagok\//i.test(l) || /^\/tanuloadatlap\/tovabbi/i.test(l)) {
    return done("mobile", "school", `/ellenorzo/v3/sajat${l}`, true);
  }

  if (/^\/dktapi\/mobil/i.test(l) || /^\/tanulok\/(orak|jogositvany)\//i.test(l)) {
    return /^\/dktapi\/mobil\/intezmenyek/i.test(l)
      ? done("dkt-mobil", "school", l)
      : done("dkt-mobil", "school", `/dktapi/mobil/intezmenyek${l}`, true);
  }

  if (/^\/dktapi\//i.test(l)) {
    // the workspace list is one endpoint (the schema allows a path on one host only); the rest is the DKT service
    if (/^\/dktapi\/intezmenyek\/munkaterek\/tanulok$/i.test(l)) return done("dkt", "school", l);
    return /^\/dktapi\/intezmenyek\/bff(\/|$)/i.test(l) ? done("dkt-web", DKT_ENTRY_HOST, l) : done("dkt-web", "kretadktapi.e-kreta.hu", l);
  }

  if (/^\/tanulok\//i.test(l)) {
    l = l.replace(/%+$/, "");
    return tanulokGroup(repo) === "teacher"
      ? done("teacher", "school", `/naplo/V3${l}`, true)
      : done("dkt-web", "kretadktapi.e-kreta.hu", `/dktapi/intezmenyek${l}`, true);
  }

  if (/^\/naplo\/v\d(\/\{\})?$/i.test(l)) return null;
  if (/^\/naplo\/v/i.test(l)) return done("teacher", "school", l);
  if (/^\/orarend\/(bejelentett|hetirend|jelenlet|oranaplozas|orarendelem)/i.test(l)) {
    return done("teacher", "school", `/naplo/V3${l}`, true);
  }

  if (!written && /^\/intezmenyek\/(hetirendek|tanevrendje)/i.test(l)) {
    return done("mobile", "school", `/ellenorzo/v3/sajat${l}`, true);
  }
  if (!written && /^\/intezmenyek\/kreta\/publikus/i.test(l)) return done("global", "kretaglobalapi.e-kreta.hu", l, true);
  if (!written && /^\/intezmenyek\/[a-z]/i.test(l) && !/^\/intezmenyek\/(funkciojogosultsagok|sajat)/i.test(l)) {
    if (low().includes("/mobil/")) return done("dkt-mobil", "school", `/dktapi/mobil${l.replace(/\/mobil(?=\/)/i, "")}`, true);
    if (/^\/intezmenyek\/munkaterek\/tanulok$/i.test(l)) return done("dkt", "school", `/dktapi${l}`, true);
    if (/^\/intezmenyek\/bff(\/|$)/i.test(l)) return done("dkt-web", DKT_ENTRY_HOST, `/dktapi${l}`, true);
    return done("dkt-web", "kretadktapi.e-kreta.hu", `/dktapi${l}`, true);
  }

  if (/^\/osztalycsoport\//i.test(l) && tanulokGroup(repo) === "teacher") {
    return done("teacher", "school", `/naplo/V3${l.replace(/%+$/, "")}`, true);
  }

  const apiPrefix = /^\/api\/v1/i.exec(l);
  const l2 = l.replace(/^\/api\/v1/i, "").replace(/^\/v1/i, "");
  if (/^\/(kommunikacio|adatszotarak|dokumentumok|ideiglenesfajlok|kreta\/[a-z]+|ugy|belepteto|uzenet|rendszeruzenetek|status|intezmenyek)(\/|$)/i.test(l2)) {
    const lower = l2.toLowerCase();
    if (["/uzenet", "/kommunikacio", "/dokumentumok", "/dokumentumok/uzenetek", "/intezmenyek"].includes(lower)) return null;
    // written on the bare host (a slash in front, no /api/v1) it is the root address; relative to an /api/v1 base it is not
    if (lower === "/ideiglenesfajlok" && !apiPrefix && (/^\//.test(s) || written !== "")) {
      return done("eadmin", "eugyintezes.e-kreta.hu", "/ideiglenesfajlok");
    }
    const web = ["/uzenet/", "/rendszeruz", "/intezmenyek/funk"].some((p) => lower.startsWith(p));
    return done(web ? "eadmin-web" : "eadmin", "eugyintezes.e-kreta.hu", `${apiPrefix ? apiPrefix[0] : "/api/v1"}${l2}`, !apiPrefix);
  }

  if (/^\/api\/[a-z]+api\//i.test(l) && !low().includes("mobileapi") && !low().includes("dwmapi")) {
    return done("web", "school", l);
  }
  if (/^\/(adminisztracio|intezmeny\/(faliujsag|informaciok)|layout\/(get|dash|update|logout)|home\/(eugy|getis|uzen|logout)|nyomtatvanyok\/|orarend\/(info|tanari)|tanulo\/|tanuloertekeles\/|hianyzas\/(hia|inf))/i.test(l)) {
    return done("web", "school", l);
  }

  return null;
}
