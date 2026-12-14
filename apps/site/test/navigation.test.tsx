import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { SITE_NAME, type Page } from "@/lib/pages";

const pages: Page[] = [{ href: "/vegpontok", label: "Végpontok" }, { href: "/forrasok", label: "Források" }];

test("header and footer list the pages in order", () => {
  for (const html of [renderToStaticMarkup(<Header pages={pages} />), renderToStaticMarkup(<Footer pages={pages} />)]) {
    expect(html).toMatch(/<nav[^>]*aria-label="[^"]+"/);
    expect(html.indexOf('href="/vegpontok"')).toBeGreaterThan(0);
    expect(html.indexOf('href="/forrasok"')).toBeGreaterThan(html.indexOf('href="/vegpontok"'));
  }
});

test("there is no empty menu while no page exists", () => {
  expect(renderToStaticMarkup(<Header pages={[]} />)).not.toContain("<nav");
  expect(renderToStaticMarkup(<Footer pages={[]} />)).not.toContain("<nav");
});

test("the site's name leads home", () =>
  expect(renderToStaticMarkup(<Header pages={[]} />)).toMatch(new RegExp(`<a[^>]*href="/"[^>]*>${SITE_NAME}</a>`)));
