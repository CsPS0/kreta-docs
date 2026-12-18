import { describe, expect, test } from "bun:test";
import { GROUPS } from "@/lib/groups";
import { groupCounts, siteCounts } from "@/lib/counts";
import { getData } from "@/lib/data";
import { PAGES, SITE_NAME } from "@/lib/pages";
import { THEME_SCRIPT } from "@/lib/theme";
import { builtFiles, builtPage, builtRoutes, isBuilt } from "./built";
import { isOtherHost, requestsInCss, requestsInHtml, requestsInJs } from "./requests";

const ENDPOINT_PAGES = new Set(getData().endpoints.map((e) => `/vegpontok/${e.id}`));

/** Pages of one type share their layout, so the first of each stands for the rest. */
const typeOf = (route: string): string => (ENDPOINT_PAGES.has(route) ? "endpoint" : route);
const ONE_OF_EACH_TYPE = [...new Map(builtRoutes().reverse().map((route) => [typeOf(route), route])).values()];

const FOOTER = "Nem hivatalos oldal. Nincs kapcsolatban a KRÉTA üzemeltetőivel.";

type Tag = { name: string; attributes: Record<string, string> };

function tagsOf(html: string): Tag[] {
  const tags: Tag[] = [];
  new HTMLRewriter()
    .on("*", { element: (e) => void tags.push({ name: e.tagName, attributes: Object.fromEntries(e.attributes) }) })
    .transform(html);
  return tags;
}

function textOf(html: string, selector: string): string {
  let text = "";
  new HTMLRewriter().on(selector, { text: (t) => void (text += t.text) }).transform(html);
  return text.replace(/\s+/g, " ").trim();
}

describe.each(ONE_OF_EACH_TYPE)("layout of %s", (route) => {
  const html = builtPage(route);
  const tags = tagsOf(html);

  test("is marked as Hungarian", () =>
    expect(tags.find((t) => t.name === "html")?.attributes.lang).toBe("hu"));

  test("has the footer sentence", () => expect(textOf(html, "footer")).toContain(FOOTER));

  test("sets the stored theme before anything is drawn", () => {
    const inHead = tagsOf(html.slice(0, html.indexOf("<body"))).filter((t) => t.name === "script");
    const inline = inHead.filter((t) => !("src" in t.attributes));
    expect(textOf(html, "head script:not([src])")).toBe(THEME_SCRIPT);
    expect(inline).toHaveLength(1);
    for (const name of ["async", "defer", "type"]) expect(inline[0]?.attributes).not.toHaveProperty(name);
  });

  test("has an icon of its own", () => {
    const icon = tags.find((t) => t.name === "link" && t.attributes.rel === "icon")?.attributes.href ?? "";
    expect(icon).toStartWith("/");
    expect(isBuilt(icon)).toBe(true);
  });

  test("has a skip link that leads to main", () => {
    expect(tags.find((t) => t.name === "a")?.attributes.href).toBe("#main");
    expect(tags.find((t) => t.name === "main")?.attributes.id).toBe("main");
  });
});

describe.each(builtRoutes())("built page %s", (route) => {
  const html = builtPage(route);
  const tags = tagsOf(html);

  test("has exactly one h1, inside main", () => {
    expect(tags.filter((t) => t.name === "h1")).toHaveLength(1);
    expect(textOf(html, "main h1")).not.toBe("");
  });

  test("asks nothing from another host", () => expect(requestsInHtml(html)).toEqual([]));

  test("links out without a referrer, and inside only to pages that exist", () => {
    for (const { attributes } of tags.filter((t) => t.name === "a")) {
      const href = attributes.href ?? "";
      expect(href).toMatch(/^(https:\/\/|\/(?!\/)|#)/);
      if (isOtherHost(href)) expect(attributes.rel).toContain("noreferrer");
      else if (href.startsWith("/"))
        expect({ href, built: isBuilt(href) }).toEqual({ href, built: true });
    }
  });
});

test("a folder or a page that is not there does not count as built", () => {
  expect(["/", "/vegpontok", "/vegpontok?csoport=web", "/icon.svg"].filter((a) => !isBuilt(a))).toEqual([]);
  expect(["/vegpontok/mobile", "/nincs-ilyen", "/vegpontok/mobile/"].filter(isBuilt)).toEqual([]);
});

test("stylesheets and scripts ask nothing from another host", () => {
  const [styles, scripts] = [builtFiles(".css"), builtFiles(".js")];
  expect(styles.length).toBeGreaterThan(0);
  expect(scripts.length).toBeGreaterThan(0);
  expect(styles.flatMap(({ text }) => requestsInCss(text))).toEqual([]);
  expect(scripts.flatMap(({ text }) => requestsInJs(text))).toEqual([]);
});

test("there is a 404 page with a way back", () => {
  const html = builtPage("/404");
  expect(textOf(html, "h1")).toBe("Nincs ilyen oldal");
  expect(tagsOf(html).some((t) => t.name === "a" && t.attributes.href === "/")).toBe(true);
});

test("every page in the menu was built", () => {
  for (const { href } of PAGES) expect(builtPage(href)).toContain("<h1");
});

describe("home page", () => {
  const html = builtPage("/");
  const main = textOf(html, "main");

  test("is named after the site", () => expect(textOf(builtPage("/"), "title")).toBe(SITE_NAME));

  test("says that it is unofficial and how much it covers", () => {
    const n = siteCounts(getData());
    expect(main).toContain("Nem hivatalos leírás fejlesztőknek");
    expect(main).toContain(`${n.endpoints} végpont`);
    expect(main).toContain(`${n.projects} nyilvános projekt`);
    expect(main).toContain(`${n.sources} leírás`);
  });

  test("lists the groups that have endpoints, and no other", () => {
    const listed = textOf(builtPage("/"), "main ul strong");
    const shown = groupCounts(getData()).map((g) => g.group);
    for (const [group, { name }] of Object.entries(GROUPS)) {
      expect({ group, listed: listed.includes(name) }).toEqual({ group, listed: shown.some((g) => g === group) });
    }
  });

  test("points to every other description, with its address", () => {
    const hrefs = tagsOf(html).filter((t) => t.name === "a").map((t) => t.attributes.href);
    expect(main).toContain("Ez nem az egyetlen leírás a Kréta API-ról.");
    for (const s of getData().sources) expect({ s: s.slug, linked: hrefs.includes(s.url) }).toEqual({ s: s.slug, linked: true });
  });

  test("takes the address of the grades apart", () => {
    expect(textOf(builtPage("/"), "main dl")).toContain("/ellenorzo/v3/sajat");
    expect(textOf(builtPage("/"), "main dl")).toContain("/Ertekelesek");
  });

  test("keeps the fixed example and hides the field where scripts do not run", () => {
    expect(main).toContain("Így áll össze egy cím:");
    expect(tagsOf(html).filter((t) => t.name === "input").map((t) => t.attributes.type)).toEqual(["hidden", "search"]);
    expect(tagsOf(html).filter((t) => t.name === "form").map((t) => t.attributes.class)).toEqual([
      expect.stringContaining("needs-script"),
    ]);
  });

  test("has one line that leads to the history", () =>
    expect(tagsOf(html.slice(html.indexOf("<main"), html.indexOf("</main>")))
      .filter((t) => t.name === "a" && t.attributes.href === "/tortenet")).toHaveLength(1));

  test("leads to the list, to every group and to the example", () => {
    const links = tagsOf(html).filter((t) => t.name === "a").map((t) => t.attributes.href);
    for (const { group } of groupCounts(getData())) expect(links).toContain(`/vegpontok?csoport=${group}`);
    expect(links).toContain("/vegpontok");
    expect(links).toContain("/vegpontok/mobile/sajat-ertekelesek");
  });
});

describe("endpoint list", () => {
  const html = builtPage("/vegpontok");

  test("holds every endpoint once, without scripts", () => {
    const links = tagsOf(html).filter((t) => t.name === "a").map((t) => t.attributes.href ?? "");
    expect(links.filter((href) => href.startsWith("/vegpontok/")).sort()).toEqual([...ENDPOINT_PAGES].sort());
  });

  test("has its groups in the site's order", () => {
    const headings: string[] = [];
    new HTMLRewriter().on("main h2", { element: () => void headings.push(""), text: (t) => void (headings[headings.length - 1] += t.text) })
      .transform(html);
    expect(headings).toEqual(groupCounts(getData()).map(({ group }) => GROUPS[group].name));
  });

  test("is marked in the menu, and only there", () => {
    const current = (route: string) => tagsOf(builtPage(route)).filter((t) => t.name === "a" && "aria-current" in t.attributes)
      .map((t) => [t.attributes.href, t.attributes["aria-current"]]);
    expect(current("/vegpontok")).toEqual([["/vegpontok", "page"], ["/vegpontok", "page"]]);
    expect(current("/")).toEqual([]);
  });

  test("does not bring the data loader to the browser", () => {
    for (const { file, text } of builtFiles(".js")) expect({ file, loader: text.includes("data problem(s)") }).toEqual({ file, loader: false });
  });
});

describe("history page", () => {
  const html = builtPage("/tortenet");
  const history = getData().history!;

  test("holds every entry and every source, without scripts", () => {
    const tags = tagsOf(html);
    expect(tags.filter((t) => t.name === "time").map((t) => t.attributes.datetime)).toEqual(history.map((e) => e.date));
    const links = new Set(tags.filter((t) => t.name === "a").map((t) => t.attributes.href));
    for (const { url } of history.flatMap((e) => e.sources)) expect(links).toContain(url);
  });

  test("has the years as headings, oldest first", () => {
    const years: string[] = [];
    new HTMLRewriter().on("main ol h2", { text: (t) => void (t.text && years.push(t.text)) }).transform(html);
    expect(years).toEqual([...new Set(history.map((e) => e.date.slice(0, 4)))]);
  });

  test("says once when the sources were read", () => {
    const days = new Set(history.flatMap((e) => e.sources.map((s) => s.readOn)));
    expect(textOf(html, "main > div > p").match(/Az összeállítás \d{4}\./g)).toHaveLength(1);
    if (days.size === 1) expect(textOf(html, "main")).not.toContain("olvasva:");
  });

  test("has a link to every year, without scripts", () => {
    const targets = tagsOf(html).filter((t) => t.name === "h2").map((t) => `#${t.attributes.id}`);
    expect(tagsOf(html).filter((t) => t.name === "a" && t.attributes.href?.startsWith("#ev-")).map((t) => t.attributes.href)).toEqual(targets);
  });

  test("stands directly after the endpoints in the menu", () =>
    expect(PAGES.slice(0, 2).map((p) => p.href)).toEqual(["/vegpontok", "/tortenet"]));
});
