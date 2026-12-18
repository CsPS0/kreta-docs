import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { SITE_NAME, type Page } from "@/lib/pages";

const pages: Page[] = [{ href: "/vegpontok", label: "Végpontok" }, { href: "/forrasok", label: "Források" }];

test("the header lists the pages in order, in the wide menu and in the phone menu", () => {
  const html = renderToStaticMarkup(<Header pages={pages} />);
  const menus = html.split(/<nav[^>]*aria-label="Fő menü"[^>]*>/).slice(1);
  expect(menus).toHaveLength(2);
  expect(html).toMatch(/<details[^>]*>\s*<summary[^>]*>\s*Menü/);
  for (const menu of menus) {
    expect(menu.indexOf('href="/vegpontok"')).toBeGreaterThan(0);
    expect(menu.indexOf('href="/forrasok"')).toBeGreaterThan(menu.indexOf('href="/vegpontok"'));
  }
});

test("the footer has no menu, only the privacy and legal pages", () => {
  const html = renderToStaticMarkup(<Footer />);
  expect(html).not.toContain("<nav");
  expect(html).toContain('href="/adatvedelem"');
  expect(html).toContain('href="/jogi-tudnivalok"');
});

test("there is no empty menu while no page exists", () => {
  expect(renderToStaticMarkup(<Header pages={[]} />)).not.toContain("<nav");
});

test("the site's name leads home", () =>
  expect(renderToStaticMarkup(<Header pages={[]} />)).toMatch(new RegExp(`<a[^>]*href="/"[^>]*>${SITE_NAME}</a>`)));
