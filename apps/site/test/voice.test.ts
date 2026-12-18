import { expect, test } from "bun:test";
import { builtPage, builtRoutes } from "./built";

/** Words with a first-person plural ending that are really third person ("to them", "their state"). */
const THIRD_PERSON = new Set(["alakjuk", "hozzájuk", "köztük", "közéjük", "közöttük", "rájuk", "állapotuk", "legtöbbjük", "kódjuk"]);

const visibleText = (html: string): string =>
  html.replace(/<(script|style|code|pre)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ");

test("no page speaks in the first person plural", () => {
  const found = builtRoutes().flatMap((route) =>
    [...visibleText(builtPage(route)).matchAll(/\p{L}+(?:unk|ünk|tuk|tük|juk|jük)(?!\p{L})/gu)]
      .map((m) => m[0].toLowerCase())
      .filter((word) => !THIRD_PERSON.has(word))
      .map((word) => `${route}: ${word}`));
  expect(found).toEqual([]);
});

test("no page says who makes the site", () => {
  const found = builtRoutes().filter((route) => /oldal(?:nak a)? (?:készítő|szerző)/i.test(visibleText(builtPage(route))));
  expect(found).toEqual([]);
});
