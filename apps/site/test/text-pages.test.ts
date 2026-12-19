import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { confidenceOf } from "@kreta-docs/schema";
import { yearly } from "@/lib/counts";
import { getData } from "@/lib/data";
import { huDate } from "@/lib/dates";
import { licenseName } from "@/lib/license";
import { loginWays } from "@/lib/login-ways";
import { PAGES } from "@/lib/pages";
import { repoLink } from "@/lib/repo-link";
import { builtPage, builtRoutes, isBuilt } from "./built";

const ds = getData();

/** The text and the links of the main part of a built page. */
function read(route: string) {
  const links: string[] = [];
  const ids: string[] = [];
  let text = "";
  // each text node on its own line, so numbers in neighbouring table cells do not read as one long hash
  let nodes = "";
  new HTMLRewriter()
    .on("main a", { element: (e) => void links.push(e.getAttribute("href") ?? "") })
    .on("main [id]", { element: (e) => void ids.push(e.getAttribute("id") ?? "") })
    .on("main", { text: (t) => { text += t.text; nodes += t.lastInTextNode ? `${t.text}\n` : t.text; } })
    .transform(builtPage(route));
  const plain = text.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
  return { links, ids, text: plain, nodes };
}

const TEXT_PAGES = ["/bejelentkezes", "/gyakorloszerver/sajat-fiok", "/szabalyok", "/forrasok", "/kimaradt"];

describe.each(TEXT_PAGES)("%s", (route) => {
  const page = read(route);

  test("leads only to sections that exist", () => {
    for (const href of page.links.filter((l) => l.startsWith("#"))) expect(page.ids).toContain(href.slice(1));
  });

  test("points only at endpoints and apps of the data", () => {
    const known = new Set([...ds.endpoints.map((e) => `/vegpontok/${e.id}`), ...ds.apps.map((a) => `/alkalmazasok/${a.slug}`)]);
    for (const href of page.links.filter((l) => /^\/(vegpontok|alkalmazasok)\/./.test(l))) expect(known).toContain(href);
  });

  test("shows no key, token or hash", () => {
    expect(page.nodes).not.toMatch(/eyJ[\w-]+\.|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-|[0-9a-f]{32}/i);
  });
});

describe("the first steps of a new reader", () => {
  test("the home page says where to begin, and its numbers are those of the data", () => {
    const { text, links } = read("/");
    expect(text).toContain("Első klienst írsz? Kezdd a Bejelentkezés oldallal");
    expect(links).toContain("/bejelentkezes");
    expect(links).toContain("/vegpontok/mobile/sajat-ertekelesek");
    expect(text.replaceAll("\u00a0", " ")).toContain(`${ds.endpoints.length} végpont, ${ds.apps.length} nyilvános projekt`);
  });

  test("the list of endpoints links the OpenAPI file", () => expect(read("/vegpontok").links).toContain("/openapi.json"));

  test("the list of apps says what a missing licence means", () =>
    expect(read("/alkalmazasok").text).toContain("Ha egy projektnél nincs licenc megadva"));
});

test("the menu leads to the login, practice server, rules and source pages, in this order", () => {
  expect(PAGES.map((p) => p.href).slice(-4)).toEqual(["/bejelentkezes", "/gyakorloszerver", "/szabalyok", "/forrasok"]);
});

describe("/bejelentkezes", () => {
  const { text, links } = read("/bejelentkezes");

  test("says first that nobody can log in here, also in a search result", () => {
    expect(text).toMatch(/^\s*Bejelentkezés\s*Itt nem lehet belépni a Krétába/);
    const html = builtPage("/bejelentkezes");
    expect(html).toMatch(/<title>Hogyan lép be egy alkalmazás \|/);
    expect(html).toMatch(/<meta name="description" content="Nem hivatalos leírás fejlesztőknek/);
  });

  test("explains the way from the login page to a token and its end", () => {
    for (const word of ["PKCE", "code_verifier", "code_challenge", "state", "expires_in", "refresh_token"]) expect(text).toContain(word);
    for (const id of ["connect-authorize", "connect-token", "connect-revocation", "account-login"]) expect(links).toContain(`/vegpontok/idp/${id}`);
  });

  test("leaves captcha and two-factor to the user", () => {
    expect(text).toContain("Ezeket a lépéseket hagyd a felhasználóra, a Kréta saját oldalán.");
    expect(text).toContain("Ez az oldal nem ír le módszert a megkerülésükre.");
  });

  test("names every app that signs in", () => {
    for (const { slug } of Object.values(loginWays(ds.apps)).flat()) expect(links).toContain(`/alkalmazasok/${slug}`);
  });

  test("sends to a new login only for invalid_grant", () => {
    expect(text).toContain("nézd meg az error mezőt. Az invalid_grant többnyire azt jelenti");
  });

  test("names the source of what happens on 401, 498 and 403", () => {
    for (const code of ["401", "498", "403"]) expect(text).toContain(code);
    expect(links.filter((l) => /\/blob\/[0-9a-f]{40}\/.+#L\d+$/.test(l)).length).toBeGreaterThan(20);
  });
});

describe("/szabalyok", () => {
  const { text, links } = read("/szabalyok");

  test("names Pala as the source", () => {
    const pala = ds.apps.find((a) => a.slug === "pala")!;
    expect(links.some((l) => l.startsWith(repoLink(pala, "docs/DEV.md")))).toBe(true);
  });

  test("says what to keep in mind with a real account before anything else", () => {
    expect(text.indexOf("Mielőtt valódi fiókkal kipróbálod")).toBeLessThan(text.indexOf("Mire figyelj a válaszok olvasásakor"));
    expect(text).toContain("nem ad engedélyt a Kréta használatára");
  });

  test("holds the rules", () => {
    for (const word of ["SulySzazalekErteke", "ErtekFajta", "KesesPercben", "IgazolasAllapota", "datumTol", "UTC", "250"]) expect(text).toContain(word);
  });
});

describe("/forrasok", () => {
  const { text, links } = read("/forrasok");

  test("lists every description with its license and the day it was read", () => {
    for (const s of ds.sources) {
      expect(links).toContain(s.url);
      expect(text).toContain(s.name);
      expect(text).toContain(huDate(s.readOn));
      expect(text).toContain(licenseName(s.license));
    }
  });

  test("counts every year and leads to its history entries", () => {
    const years = yearly(ds);
    expect(text).toContain("Évről évre");
    expect(years.reduce((n, y) => n + y.projects, 0)).toBe(ds.apps.length);
    expect(years.reduce((n, y) => n + y.started, 0)).toBe(ds.apps.filter((a) => a.started).length);
    for (const y of years.filter((y) => y.kreta + y.api + y.app > 0)) expect(links).toContain(`/tortenet#ev-${y.year}`);
  });

  test("lists every app with its license and the version that was read", () => {
    for (const a of ds.apps) {
      expect(links).toContain(`/alkalmazasok/${a.slug}`);
      expect(links).toContain(repoLink(a));
      expect(text).toContain(licenseName(a.license));
    }
  });

  test("says what was not read", () => {
    for (const name of ["gokreta", "kreta-cli", "Postman", "Codeberg"]) expect(text).toContain(name);
  });

  test("counts the endpoints at each label", () => {
    for (const value of ["verified", "multiple", "single", "old"] as const) {
      expect(text).toContain(`${ds.endpoints.filter((e) => confidenceOf(e, ds) === value).length} végpont`);
    }
  });

  test("leads to the OpenAPI file and to the left-out addresses", () => {
    expect(links).toEqual(expect.arrayContaining(["/openapi.json", "/kimaradt"]));
    expect(isBuilt("/openapi.json")).toBe(true);
  });
});

test("/kimaradt lists every left-out address with its reason", () => {
  const { text } = read("/kimaradt");
  for (const { path, reason } of ds.leftOut) {
    expect(text.replace(/\s/g, "")).toContain(path.replace("{school}", "iskola.e-kreta.hu"));
    expect(text).toContain(reason);
  }
});

/** Many clients send the same key. It is public in their code but not ours to publish, so only its hash stands here. */
const CLIENT_KEY = "3a67a121d2e794b819fb2d66802e1581f9f1b67a919105b0a93a810429e8e21e";

test("no page and no OpenAPI file holds the clients' key", () => {
  const json = readFileSync(join(import.meta.dir, "..", "out", "openapi.json"), "utf8");
  for (const body of [json, ...builtRoutes().map(builtPage)]) {
    for (const [id] of body.matchAll(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi)) {
      expect(new Bun.CryptoHasher("sha256").update(id.toLowerCase()).digest("hex")).not.toBe(CLIENT_KEY);
    }
  }
});
