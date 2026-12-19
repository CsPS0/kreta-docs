import { describe, expect, test } from "bun:test";
import type { App, Usage } from "@kreta-docs/schema";
import { renderToStaticMarkup } from "react-dom/server";
import { AppList } from "@/components/AppList";
import { AppPage } from "@/components/AppPage";
import { CompareTable } from "@/components/CompareTable";
import { Comparison } from "@/components/Comparison";
import { appList, countsOf, countText, filterApps, readAppFilters, relativesOf, writeAppFilters } from "@/lib/apps";
import { articleOf, shownOf } from "@/lib/article";
import { compareData } from "@/lib/compare";
import { getData } from "@/lib/data";
import { huDate } from "@/lib/dates";
import { licenseName } from "@/lib/license";
import { evidenceUrl, repoLink } from "@/lib/repo-link";
import { builtPage } from "./built";
import { endpoint, fixture, operation } from "./fixture";

const textOf = (html: string) => html.replace(/<wbr\/?>/g, "").replaceAll("\u00a0", " ").replace(/<[^>]*>/g, "|").replace(/(\|\s*)+/g, "|");
function hrefsOf(html: string): string[] {
  const hrefs: string[] = [];
  new HTMLRewriter().on("a", { element: (a) => void hrefs.push(a.getAttribute("href") ?? "") }).transform(html);
  return hrefs;
}
const headingsOf = (html: string, level: 2 | 3) =>
  [...html.matchAll(new RegExp(`<h${level}[^>]*>(.*?)</h${level}>`, "g"))].map((m) => m[1]!.replace(/<[^>]*>/g, ""));

const base = { ...fixture.apps[0]!, url: "https://github.com/a/b", commit: "abc" };
const ora: App = {
  ...base, url: "https://github.com/a/ora", commit: "0123456789abcdef", family: "orak", familyReason: "Ugyanaz a készítő.",
  status: "working", statusReason: "A 2.0 kiadás 2026-11-05-én jelent meg.", license: "MIT", lastActive: "2026-11-19",
  login: "Webnézetben lép be.", summary: "Órarend terminálban.",
};
const ds = {
  ...fixture,
  apps: [
    ora,
    { ...fixture.apps[1]!, url: base.url, kind: "library" as const, lastActive: "2020-01-02" },
    { ...fixture.apps[2]!, url: base.url, family: "orak" },
    { ...fixture.apps[3]!, url: base.url, status: "retired" as const, statusReason: "A README szerint megszűnt.", summary: "Saját kérést nem küld.", lastActive: "2020-01" },
  ],
  sources: [{ slug: "leiras", name: "Óraleírás", url: "https://example.org/ora", license: null, readOn: "", family: "orak", covers: "", era: "current" as const }],
  history: [
    { date: "2019-11-07", title: "Elindul az Óra", apps: ["ora", "kek"] },
    { date: "2020", title: "Új kiadás", apps: ["old-docs", "ora"] },
    { date: "2021", title: "Másról szól", apps: ["kek"] },
  ].map((event) => ({ ...event, kind: "app" as const, text: "Szöveg.", sources: [{ title: "S", url: "https://example.org/s", readOn: "2026-12-14" }] })),
};
const page = (slug: string) => renderToStaticMarkup(<AppPage ds={ds} app={ds.apps.find((a) => a.slug === slug)!} />);

test("the filters of the app list live in the address, and values that do not occur are ignored", () => {
  const apps = appList(ds);
  const shown = (query: string) => filterApps(apps, readAppFilters(query, apps)).map((a) => a.slug);
  expect(shown("?fajta=library")).toEqual(["kek"]);
  expect(shown("?fajta=app&allapot=retired")).toEqual(["never-used"]);
  expect(shown("?fajta=library&allapot=working")).toEqual([]);
  expect(shown("?fajta=docs&allapot=nincs-ilyen")).toHaveLength(4);
  for (const filters of [{ kind: "", status: "" }, { kind: "library", status: "working" }] as const)
    expect(readAppFilters(writeAppFilters(filters), apps)).toEqual(filters);
  expect(writeAppFilters({ kind: "", status: "" })).toBe("");
});

/** Four methods of one address: Óra uses two, one of them in two ways, and Kék another one. */
const withMethods = {
  ...ds,
  endpoints: [...ds.endpoints, endpoint("web/tobb", "/Tobb", [], {
    operations: [operation("GET", "read"), operation("POST", "write"), operation("DELETE", "write")],
    usage: ([["ora", "DELETE", "called"], ["ora", "GET", "called"], ["ora", "GET", "docs-only"], ["kek", "POST", "docs-only"], ["szurke-ora", "unknown", "called"]] as const)
      .map(([app, method, state]): Usage => ({ app, method, state, evidence: [] })),
  })],
};

test("an endpoint counts once for an app, whatever methods it uses, and as called if one of them is", () => {
  expect(countsOf(withMethods.endpoints, "ora")).toEqual({ endpoints: 4, called: 1, unchecked: 3 });
  expect(countsOf(withMethods.endpoints, "kek")).toEqual({ endpoints: 4, called: 0, unchecked: 3 });
  expect(appList(withMethods).find((a) => a.slug === "ora")).toMatchObject({ endpoints: 4, called: 1 });
  expect(countText({ endpoints: 56, called: 24, unchecked: 0 })).toBe("56 végpont (hívja:\u00a024, nem hívja:\u00a032)");
  expect(countText({ endpoints: 24, called: 24, unchecked: 0 })).toBe("24 végpont (hívja:\u00a024)");
  expect(countText({ endpoints: 8, called: 0, unchecked: 7 })).toBe("8 végpont (hívja:\u00a00, még nincs átnézve:\u00a07, nem hívja:\u00a01)");
  expect(countText({ endpoints: 0, called: 0, unchecked: 0 })).toBe("0 végpont");
});

test("how many are shown has the right article too", () => {
  expect(shownOf(4, 4, "végpont")).toBe("Mind a 4 végpont");
  expect(shownOf(5, 5, "találat")).toBe("Mind az 5 találat");
  expect(shownOf(54, 54, "bejegyzés")).toBe("Mind az 54 bejegyzés");
  expect(shownOf(3, 59, "projekt")).toBe("3 projekt az 59 közül");
  expect(shownOf(0, 43, "bejegyzés")).toBe("0 bejegyzés a 43 közül");
});

test("a number or a name gets the article it is spoken with", () => {
  expect([1, 5, 59, 512, 1360, "Arisztokréta", "Óra", "efilc"].map(articleOf)).toEqual(Array(8).fill("az"));
  expect([4, 10, 15, 43, 100, 376, "Pala", "RozsdásFilc"].map(articleOf)).toEqual(Array(8).fill("a"));
});

test("does not say who writes Pala", () => {
  const own = { ...ora, slug: "pala", name: "Pala" };
  expect(renderToStaticMarkup(<AppPage ds={{ ...ds, apps: [own] }} app={own} />)).not.toContain("készítője");
  expect(renderToStaticMarkup(<AppList apps={appList({ ...ds, apps: [own, ora] })} />)).not.toContain("készítője");
});

test("dates are in Hungarian form, as exact as they are known", () => {
  expect(huDate("2022")).toBe("2022");
  expect(huDate("2022-11")).toBe("2022. november");
  expect(huDate("2026-01-05")).toBe("2026. január 5.");
});

test("licenses are named as the site names them", () => {
  expect(licenseName("AGPL-3.0")).toBe("AGPL-3.0");
  expect(licenseName("LicenseRef-Non-Sellable")).toBe("egyedi licenc");
  expect(licenseName(null)).toBe("nincs megadva");
});

test("links to a repository lead to the version that was read", () => {
  const github = { ...base, url: "https://github.com/a/b", commit: "abc" };
  expect(repoLink(github)).toBe("https://github.com/a/b/tree/abc");
  expect(repoLink(github, "src/[id]/x y.ts")).toBe("https://github.com/a/b/blob/abc/src/%5Bid%5D/x%20y.ts");
  expect(repoLink(github, "a.ts", 7)).toBe("https://github.com/a/b/blob/abc/a.ts#L7");
  const codeberg = { ...base, url: "https://codeberg.org/a/b", commit: "abc" };
  expect(repoLink(codeberg)).toBe("https://codeberg.org/a/b/src/commit/abc");
  expect(repoLink(codeberg, "a.rs", 7)).toBe("https://codeberg.org/a/b/src/commit/abc/a.rs#L7");
});

describe("the app list", () => {
  const html = renderToStaticMarkup(<AppList apps={appList(ds)} />);
  const text = textOf(html);

  test("has every app, the one with the most endpoints first, then by name", () => {
    expect(appList(ds).map(({ slug, endpoints }) => [slug, endpoints])).toEqual([["kek", 3], ["ora", 3], ["szurke-ora", 1], ["never-used", 0]]);
    expect(hrefsOf(html)).toEqual(["/alkalmazasok/kek", "/alkalmazasok/ora", "/alkalmazasok/szurke-ora", "/alkalmazasok/never-used"]);
  });

  test("says kind, license, number of endpoints, and the status with its reason", () => {
    expect(text).toContain("könyvtár");
    expect(text).toContain("nincs megadva");
    expect(text).toContain("3 végpont");
    expect(text).toMatch(/friss kiadása van[^a-zá-ű]*A 2\.0 kiadás 2026-11-05-én jelent meg\./);
    expect(text).toMatch(/valószínűleg már nem működik[^a-zá-ű]*A README szerint megszűnt\./);
  });

  test("says why an app has no endpoint", () => {
    expect(text).toContain("0 végpont");
    expect(text).toContain("Saját kérést nem küld.");
  });

  test("offers only values that occur, and no control where scripts do not run", () => {
    expect([...html.matchAll(/<option value="([^"]*)"/g)].map((m) => m[1])).toEqual(["", "app", "library", "", "working", "unknown", "retired"]);
    expect(html).toMatch(/<form[^>]*class="[^"]*needs-script/);
    expect(html.replace(/<form.*<\/form>/s, "")).not.toMatch(/<(input|select|button)/);
  });
});

describe("the page of an app", () => {
  test("has the facts, with the link to the version that was read and the date of its last change", () => {
    const text = textOf(page("ora"));
    for (const fact of ["Órarend terminálban.", "alkalmazás", "MIT", "az olvasott változat kelte: 2026. november 19.", "0123456"]) expect(text).toContain(fact);
    expect(text).toMatch(/friss kiadása van[^a-zá-ű]*A 2\.0 kiadás/);
    expect(hrefsOf(page("ora"))).toContain("https://github.com/a/ora/tree/0123456789abcdef");
  });

  test("links the repository as it is now, and a website only when the project has one", () => {
    const ora = ds.apps.find((a) => a.slug === "ora")!;
    expect(hrefsOf(page("ora"))).toContain(ora.url);
    expect(textOf(page("ora"))).not.toContain("Weboldal");
    const html = renderToStaticMarkup(<AppPage ds={ds} app={{ ...ora, website: "https://ora.example/" }} />);
    expect(hrefsOf(html)).toContain("https://ora.example/");
    expect(textOf(html)).toContain("|Weboldal|ora.example|");
  });

  test("says how it signs in only when that is known", () => {
    expect(headingsOf(page("ora"), 2)).toEqual(["Bejelentkezés", "Rokon projektek", "Történet", "Végpontok"]);
    expect(page("ora")).toContain("Webnézetben lép be.");
    expect(headingsOf(page("kek"), 2)).toEqual(["Rokon projektek", "Történet", "Végpontok"]);
  });

  test("links the related projects and documents, not itself", () => {
    expect(relativesOf(ora, ds)).toEqual({ apps: [ds.apps[2]!], sources: ds.sources });
    const hrefs = hrefsOf(page("ora"));
    expect(hrefs).toContain("/alkalmazasok/szurke-ora");
    expect(hrefs).toContain("https://example.org/ora");
    expect(hrefs).not.toContain("/alkalmazasok/ora");
    expect(page("ora")).toContain("Ugyanaz a készítő.");
  });

  test("has its endpoints under their groups, with the state", () => {
    expect(headingsOf(page("ora"), 3)).toEqual(["Mobil API", "Bejelentkezés"]);
    expect(hrefsOf(page("ora"))).toContain("/vegpontok/idp/connect-token");
    expect(textOf(page("ora"))).toContain("még nincs átnézve");
    expect(hrefsOf(page("ora"))).not.toContain("/vegpontok/mobile/lista-osszes");
  });

  test("shows each method next to its own state, and counts the endpoint once", () => {
    const html = renderToStaticMarkup(<AppPage ds={withMethods} app={ora} />);
    expect(hrefsOf(html).filter((href) => href === "/vegpontok/web/tobb")).toHaveLength(1);
    expect(textOf(html)).toContain("4 végpont (hívja: 1, még nincs átnézve: 3)");
    const row = html.split("<li").find((part) => part.includes("/vegpontok/web/tobb"))!;
    const uses = html.slice(html.indexOf(row)).split("</section>")[0]!;
    expect(textOf(uses)).toMatch(/\|GET\|hívja\|GET\|csak a leírásában\|DELETE\|hívja\|/);
  });

  describe("a row", () => {
    const withUse = {
      ...ds,
      endpoints: [
        endpoint("web/egy", "/Egy", [], {
          title: "Egy dolog", address: "assumed",
          usage: [{
            app: "ora", method: "POST", state: "called", how: "A `kuld()` küldi <b>.",
            evidence: [{ file: "src/a/api.ts", line: 7 }, { file: "src/b/api.ts", line: 9 }, { url: "https://example.org/leiras", readOn: "2026-12-14" }],
          }],
        }),
        endpoint("web/ketto", "/Ketto", ["ora", "kek"]),
      ],
    };
    const html = renderToStaticMarkup(<AppPage ds={withUse} app={ora} />);
    const row = (id: string) => html.slice(html.indexOf(`/vegpontok/${id}"`)).split("</section>")[0]!.split('href="/vegpontok/')[0]!;

    test("says how the app uses the endpoint, as text", () => {
      expect(row("web/egy")).toMatch(/A <code[^>]*>kuld\(\)<\/code> küldi &lt;b&gt;\./);
      expect(row("web/ketto")).not.toContain("<code");
    });

    test("links every place in the code, with names that tell the files apart", () => {
      const at = "https://github.com/a/ora/blob/0123456789abcdef/src";
      expect(hrefsOf(row("web/egy").replace(/^[^>]*>/, ""))).toEqual([`${at}/a/api.ts#L7`, `${at}/b/api.ts#L9`, "https://example.org/leiras"]);
      const text = row("web/egy").replace(/<[^>]*>/g, "");
      for (const name of ["a/api.ts:7", "b/api.ts:9", "leírás, olvasva: 2026. december 14."]) expect(text).toContain(name);
    });

    test("says how sure the address is, and if it is assumed", () => {
      expect(textOf(row("web/egy"))).toMatch(/\|egy forrás\|.*feltételezett cím/);
      expect(textOf(row("web/ketto"))).toContain("több forrás");
      expect(textOf(row("web/ketto"))).not.toContain("feltételezett");
      expect(textOf(html)).toContain("hány egymástól független forrásból");
      expect(textOf(html)).toContain("A feltételezett cím nincs megerősítve; hogy miért, azt a végpont oldala írja le.");
      expect(textOf(page("ora"))).not.toContain("feltételezett");
    });

    test("has nothing but the title and the path in its link, and the title looks like one", () => {
      const link = /<a [^>]*href="\/vegpontok\/web\/egy"[^>]*>(.*?)<\/a>/.exec(html)![1]!;
      expect(link.replace(/<[^>]*>/g, "")).toBe("Egy dolog/Egy");
      expect(link).toMatch(/<span class="[^"]*text-link underline[^"]*">Egy dolog</);
      expect(textOf(html)).toContain("Hogy egy végpont mire való, azt a saját oldala írja le: a nevére kattintva nyílik meg.");
    });
  });

  test("has links to its groups, and back from each, when there is more than one", () => {
    const jumps = (slug: string) => hrefsOf(page(slug)).filter((href) => href.startsWith("#"));
    expect(jumps("ora")).toEqual(["#mobile", "#idp", "#csoportok", "#csoportok"]);
    expect(page("ora").match(/Vissza a csoportokhoz/g)).toHaveLength(2);
    for (const id of ["mobile", "idp", "csoportok"]) expect(page("ora")).toContain(`id="${id}"`);
    expect(jumps("szurke-ora")).toEqual([]);
  });

  test("lists the history entries that name it, each with a link to its year", () => {
    const html = page("ora");
    expect(headingsOf(html, 2)).toContain("Történet");
    expect(hrefsOf(html).filter((href) => href.startsWith("/tortenet"))).toEqual(["/tortenet#ev-2019", "/tortenet#ev-2020"]);
    expect(textOf(html)).toContain("2019. november 7.");
    expect(textOf(html)).toContain("Elindul az Óra");
    expect(html).not.toContain("Másról szól");
    expect(headingsOf(page("szurke-ora"), 2)).not.toContain("Történet");
  });

  test("without endpoints says so and offers no comparison", () => {
    expect(headingsOf(page("never-used"), 3)).toEqual([]);
    expect(textOf(page("never-used"))).toContain("A kódjában nincs ismert végpont.");
    expect(hrefsOf(page("never-used")).some((href) => href.includes("osszehasonlitas"))).toBe(false);
    expect(hrefsOf(page("ora"))).toContain("/alkalmazasok/osszehasonlitas?app=ora");
  });

  test("shows text from the data as text", () => {
    expect(page("kek")).toContain("Kék &lt;b&gt;Napló&lt;/b&gt;");
    expect(page("kek")).not.toContain("<b>");
  });
});

describe("the comparison", () => {
  const data = compareData({
    ...ds,
    endpoints: [
      ...ds.endpoints,
      endpoint("web/egyforma", "/Egyforma", [], {
        usage: ["ora", "kek"].map((app) => ({ app, method: "GET" as const, state: "called" as const, evidence: [] })),
      }),
    ],
  });
  const table = (apps: string[], onlyDifferent = false) =>
    renderToStaticMarkup(<CompareTable data={data} apps={apps} onlyDifferent={onlyDifferent} />);

  test("has a column for each app in the chosen order, and the groups in the site's order", () => {
    const html = table(["ora", "never-used"]);
    expect([...html.matchAll(/<th scope="col"[^>]*>(.*?)<\/th>/g)].map((m) => textOf(m[1]!)))
      .toEqual(["Végpont", "|Kréta Óra|", "|Senkié|"]);
    expect(textOf(/<thead.*?<\/thead>/s.exec(html)![0])).toContain("|Összesen|4 végpont (hívja: 1, még nincs átnézve: 3)|0 végpont|");
    expect([...html.matchAll(/<th scope="rowgroup"[^>]*>(.*?)<\/th>/g)].map((m) => textOf(m[1]!).replaceAll("|", "")))
      .toEqual(["Mobil API", "Bejelentkezés", "Webes napló"]);
  });

  test("says every state in words, also when an app does not have the endpoint", () => {
    const rows = table(["ora", "kek"]).split("<tr").filter((row) => row.includes("<td"));
    const cells = (id: string) => [...rows.find((row) => row.includes(`/vegpontok/${id}"`))!.matchAll(/<td[^>]*>(.*?)<\/td>/g)]
      .map((m) => /sr-only">([^<]*)</.exec(m[1]!)?.[1]);
    expect(cells("web/egyforma")).toEqual(["hívja", "hívja"]);
    expect(cells("mobile/lista")).toEqual(["még nincs átnézve", "nem szerepel"]);
  });

  test("names the methods where an endpoint has more than one", () => {
    const html = renderToStaticMarkup(<CompareTable data={compareData(withMethods)} apps={["ora", "kek", "szurke-ora"]} onlyDifferent />);
    const row = html.split("<tr").find((part) => part.includes("/vegpontok/web/tobb"))!;
    const cells = [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((m) => [...m[1]!.matchAll(/sr-only">([^<]*)</g)].map((w) => w[1]));
    expect(cells).toEqual([["GET: hívja", "DELETE: hívja"], ["POST: csak a leírásában"], ["ismeretlen módszer: hívja"]]);
    expect(textOf(html)).toContain("Ahol egy címnek több módszere is van");
    const oneMethod = compareData({ ...ds, endpoints: [ds.endpoints[0]!] });
    expect(textOf(renderToStaticMarkup(<CompareTable data={oneMethod} apps={["ora", "kek"]} onlyDifferent={false} />))).not.toContain("több módszere");
  });

  test("explains only the signs that the chosen apps have, also while rows are hidden", () => {
    const legend = (html: string) => [...(/<dl.*?<\/dl>/s.exec(html)?.[0] ?? "").matchAll(/sr-only">([^<]*)</g)].map((m) => m[1]);
    expect(legend(table(["ora", "kek"]))).toEqual(["hívja", "még nincs átnézve", "nem szerepel"]);
    expect(legend(table(["ora", "kek"], true))).toEqual(["hívja", "még nincs átnézve", "nem szerepel"]);
    expect(legend(table(["ora"]))).toEqual(["hívja", "még nincs átnézve"]);
    expect(legend(table([]))).toEqual([]);
  });

  test("can hide the rows where all apps agree", () => {
    expect(table(["ora", "kek"])).toContain("/vegpontok/web/egyforma");
    const html = table(["ora", "kek"], true);
    expect(html).not.toContain("/vegpontok/web/egyforma");
    expect(html).not.toContain("Webes napló");
    expect(html).toContain("/vegpontok/mobile/lista");
  });

  test("says so when nothing is left to show", () => {
    expect(textOf(table([]))).toContain("Válassz");
    expect(textOf(table(["never-used"]))).toContain("Nincs mit összehasonlítani.");
    const same = compareData({ ...ds, endpoints: [ds.endpoints[2]!] });
    expect(textOf(renderToStaticMarkup(<CompareTable data={same} apps={["ora", "kek"]} onlyDifferent />))).toContain("minden sorban ugyanaz áll mindegyiknél");
  });

  test("does not let a missing note look like a missing feature", () => {
    const warning = "A vonal nem azt jelenti, hogy az alkalmazás nem tudja az adott dolgot";
    expect(textOf(table(["ora", "kek"]))).toContain(warning);
    expect(textOf(table(["ora", "kek"]))).toContain("ennél az alkalmazásnál ez a cím nem szerepel");
    expect(textOf(table(["ora"]))).not.toContain(warning);
    expect(textOf(table(["ora", "kek"]))).toContain("5 végpont szerepel legalább az egyiknél; 2 sorban nem ugyanaz áll mindegyiknél.");
    expect(textOf(table(["ora", "kek"], true))).toContain("2 eltérő sor az 5 közül.");
  });

  test("names the apps without endpoints, with the page that says why", () => {
    const html = table(["ora", "never-used"]);
    expect(textOf(html)).toContain("A Senkié kódjában nincs ismert végpont; az okát |az oldala|írja le.");
    expect(textOf(table(["ora", "kek"]))).not.toContain("nincs ismert végpont");
  });

  test("says everything about a cell and a column once", () => {
    expect(table(["ora", "kek"])).not.toContain("title=");
    expect(table(["ora"]).match(/hívja:\s1/g)).toHaveLength(1);
  });

  test("keeps the hidden words inside the box that scrolls, or else they make the page itself wider than a phone", () => {
    const box = /<div[^>]*role="region"[^>]*class="([^"]*)"/.exec(table(["ora", "kek"]))![1]!.split(" ");
    expect(box).toContain("overflow-auto");
    expect(box).toContain("relative");
  });

  test("refuses a seventh app with a message instead of a table", () => {
    const many = { ...data, apps: "abcdefg".split("").map((slug) => ({ slug, name: slug, repo: slug, endpoints: 0, called: 0, unchecked: 0 })) };
    const html = renderToStaticMarkup(<CompareTable data={many} apps={"abcdefg".split("")} onlyDifferent={false} />);
    expect(html).toContain("Legfeljebb 6 alkalmazás hasonlítható össze. Vegyél ki belőlük.");
    expect(html).not.toContain("<table");
  });

  test("offers the apps with their repositories, because some names are alike", () => {
    const named = { ...data, apps: data.apps.map((a) => ({ ...a, repo: `valaki/${a.slug}` })) };
    expect(renderToStaticMarkup(<Comparison data={named} />)).toContain(">Kréta Óra (valaki/ora)</option>");
  });

  test("offers no control where scripts do not run", () => {
    const html = renderToStaticMarkup(<Comparison data={data} />);
    expect(html).toMatch(/<div[^>]*class="[^"]*needs-script/);
    for (const id of [...html.matchAll(/<(?:input|select)[^>]* id="([^"]+)"/g)].map((m) => m[1]!)) expect(html).toContain(`for="${id}"`);
  });
});

describe("the built pages", () => {
  const data = getData();

  // One test for each app: reading all pages for the first time after a build takes longer than one test may.
  test.each(data.apps.map((app) => app.slug))("%s has a page with every endpoint it uses, how, and where in its code", (slug) => {
    const used = data.endpoints.filter((e) => e.usage.some((u) => u.app === slug)).map((e) => `/vegpontok/${e.id}`);
    const html = builtPage(`/alkalmazasok/${slug}`);
    const links = hrefsOf(html);
    expect(links.filter((href) => href.startsWith("/vegpontok/")).toSorted()).toEqual(used.toSorted());

    const app = data.apps.find((a) => a.slug === slug)!;
    const usages = data.endpoints.flatMap((e) => e.usage.filter((u) => u.app === slug));
    const missing = usages.flatMap((u) => u.evidence.map((e) => evidenceUrl(app, e))).filter((url) => !links.includes(url));
    expect(missing).toEqual([]);
    let text = "";
    new HTMLRewriter().on("article p", { text: (t) => void (text += t.text) }).transform(html);
    const inHtml = (how: string) => renderToStaticMarkup(<>{how.replaceAll("`", "")}</>);
    expect(usages.filter(({ how }) => how !== undefined && !text.includes(inHtml(how)))).toEqual([]);
  });

  test("links to the history lead to a year that is there", () => {
    const history = builtPage("/tortenet");
    const links = data.apps.flatMap((app) => hrefsOf(builtPage(`/alkalmazasok/${app.slug}`))).filter((href) => href.startsWith("/tortenet#"));
    expect(links.length).toBeGreaterThan(0);
    for (const href of new Set(links)) expect(history).toContain(`id="${href.split("#")[1]}"`);
  });

  test("the list has every app without scripts", () => {
    const links = hrefsOf(builtPage("/alkalmazasok"));
    for (const { slug } of data.apps) expect(links).toContain(`/alkalmazasok/${slug}`);
    expect(links).toContain("/alkalmazasok/osszehasonlitas");
  });

  test("the comparison starts with Firka, Folio and Pala without scripts", () => {
    const columns = [...builtPage("/alkalmazasok/osszehasonlitas").matchAll(/<th scope="col"[^>]*>(.*?)<\/th>/g)].map((m) => textOf(m[1]!));
    expect(columns.map((c) => c.split("|")[1] ?? c)).toEqual(["Végpont", "Firka", "Folio", "Pala"]);
  });
});
