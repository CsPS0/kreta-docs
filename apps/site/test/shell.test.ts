import { describe, expect, test } from "bun:test";
import { GROUPS } from "@/components/groups";
import { groupCounts, siteCounts } from "@/lib/counts";
import { getData } from "@/lib/data";
import { PAGES, SITE_NAME } from "@/lib/pages";
import { builtPage, builtRoutes, builtStyles } from "./built";

const FOOTER = "Nem hivatalos oldal. Nincs kapcsolatban a KRÉTA üzemeltetőivel.";
const OTHER_HOST = /(^|[\s,])([a-z][a-z0-9+.-]*:)?\/\//i;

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

describe.each(builtRoutes())("built page %s", (route) => {
  const html = builtPage(route);
  const tags = tagsOf(html);

  test("is marked as Hungarian", () =>
    expect(tags.find((t) => t.name === "html")?.attributes.lang).toBe("hu"));

  test("has the footer sentence", () => expect(textOf(html, "footer")).toContain(FOOTER));

  test("has exactly one h1, inside main", () => {
    expect(tags.filter((t) => t.name === "h1")).toHaveLength(1);
    expect(textOf(html, "main h1")).not.toBe("");
  });

  test("asks nothing from another host", () => {
    const requested = tags
      .filter((t) => t.name !== "a")
      .flatMap((t) => ["src", "srcset", "href", "action", "data", "poster", "style"].map((a) => t.attributes[a] ?? ""));
    expect(requested.filter((value) => OTHER_HOST.test(value))).toEqual([]);
  });

  test("links out without a referrer, and inside only to pages that exist", () => {
    for (const { attributes } of tags.filter((t) => t.name === "a")) {
      const href = attributes.href ?? "";
      if (OTHER_HOST.test(href)) expect(attributes.rel).toContain("noreferrer");
      else if (href.startsWith("/")) expect(builtPage(href.replace(/[?#].*$/, ""))).not.toBe("");
    }
  });

  test("has a skip link that leads to main", () => {
    expect(tags.find((t) => t.name === "a")?.attributes.href).toBe("#main");
    expect(tags.find((t) => t.name === "main")?.attributes.id).toBe("main");
  });
});

test("stylesheets ask nothing from another host", () => {
  const styles = builtStyles();
  expect(styles.length).toBeGreaterThan(0);
  for (const { css } of styles) {
    expect(css).not.toMatch(/url\(\s*["']?([a-z][a-z0-9+.-]*:)?\/\//i);
    expect(css).not.toMatch(/@import/i);
  }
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
  const main = textOf(builtPage("/"), "main");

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

  test("takes the address of the grades apart", () => {
    expect(textOf(builtPage("/"), "main dl")).toContain("/ellenorzo/v3/sajat");
    expect(textOf(builtPage("/"), "main dl")).toContain("/Ertekelesek");
  });

  test("shows no control that does nothing yet", () =>
    expect(tagsOf(builtPage("/")).filter((t) => ["input", "select", "form"].includes(t.name))).toEqual([]));
});
