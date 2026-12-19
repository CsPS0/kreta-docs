import { describe, expect, test } from "bun:test";
import type { HistoryEvent } from "@kreta-docs/schema";
import { renderToStaticMarkup } from "react-dom/server";
import { HistoryEntry } from "@/components/HistoryEntry";
import { HistoryList, Timeline } from "@/components/HistoryList";
import { byYear, historyOf, kindCounts, readKinds, usualReadDay, writeKinds } from "@/lib/history";
import { fixture } from "./fixture";

const event = (over: Partial<HistoryEvent> = {}): HistoryEvent => ({
  date: "2020-05", kind: "api", title: "Cím", text: "Szöveg.",
  sources: [{ title: "Cikk", url: "https://example.invalid/a", readOn: "2026-12-14" }], ...over,
});
const items = historyOf({ ...fixture, history: [
  event({ date: "2019", kind: "kreta", title: "Első" }),
  event({ date: "2019-11-07", kind: "app", title: "Második", apps: ["kek", "old-docs", "ora"], note: "Nem biztos." }),
  event({ title: "Harmadik <img src=x>" }),
] });
const entry = (i: number, readDay?: string) => renderToStaticMarkup(<HistoryEntry item={items[i]!} readDay={readDay} />);
const textOf = (html: string) => html.replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");

describe("the address", () => {
  test("keeps the kinds, in the order they are offered", () => {
    expect(writeKinds(["app", "kreta"])).toBe("?szures=kreta,app");
    expect(readKinds("?szures=app,kreta")).toEqual(["kreta", "app"]);
  });
  test("is bare without a filter", () => {
    expect(writeKinds([])).toBe("");
    expect(readKinds("")).toEqual([]);
  });
  test("ignores what it does not know", () => expect(readKinds("?szures=nope,API,,app,__proto__&q=x")).toEqual(["app"]));
});

describe("the list", () => {
  test("counts every kind", () => expect(Object.fromEntries(kindCounts(items))).toEqual({ kreta: 1, api: 1, app: 1 }));

  test("stands under its years; no kind means all, and a year with nothing left goes away", () => {
    const years = (...kinds: Parameters<typeof byYear>[1]) =>
      byYear(items, kinds).map(({ year, items }) => [year, items.map((item) => item.title)]);
    expect(years()).toEqual([["2019", ["Első", "Második"]], ["2020", ["Harmadik <img src=x>"]]]);
    expect(years("api")).toEqual([["2020", ["Harmadik <img src=x>"]]]);
    expect(years("kreta", "app")).toEqual([["2019", ["Első", "Második"]]]);
  });

  test("has a link to every year that is shown, and no other", () => {
    const html = renderToStaticMarkup(<HistoryList items={items} />);
    const nav = /<nav aria-label="Évek".*?<\/nav>/s.exec(html)![0];
    expect([...nav.matchAll(/href="#([^"]+)"[^>]*>(\d+)</g)].map((m) => [m[1], m[2]])).toEqual([["ev-2019", "2019"], ["ev-2020", "2020"]]);
    expect([...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1])).toEqual(["ev-2019", "ev-2020"]);
    const filtered = renderToStaticMarkup(<Timeline years={byYear(items, ["api"])} />);
    expect([...filtered.matchAll(/href="#([^"]+)"/g)].map((m) => m[1])).toEqual(["ev-2020"]);
  });

  test("the filter says its name once and uses the plural", () => {
    const form = /<form.*<\/form>/s.exec(renderToStaticMarkup(<HistoryList items={items} />))![0];
    expect(form).not.toContain("aria-label");
    expect(form.match(/Szűrés/g)).toHaveLength(1);
    expect(form).toContain("Alkalmazások");
  });

  test("before React starts has everything, and no control where scripts do not run", () => {
    const html = renderToStaticMarkup(<HistoryList items={items} />);
    for (const { title } of items) expect(html).toContain(title.replace("<", "&lt;").replace(">", "&gt;"));
    expect(textOf(html)).toContain("Mind a 3 bejegyzés");
    const five = historyOf({ ...fixture, history: ["2001", "2002", "2003", "2004", "2005"].map((date) => event({ date })) });
    expect(textOf(renderToStaticMarkup(<HistoryList items={five} />))).toContain("Mind az 5 bejegyzés");
    expect(html).toMatch(/<form[^>]*class="[^"]*needs-script/);
    expect(html.replace(/<form.*<\/form>/s, "")).not.toMatch(/<(input|select|button)/);
  });
});

describe("an entry", () => {
  test("has the date in Hungarian and for machines, the kind in words, the title and the text", () => {
    expect(entry(1)).toMatch(/<time dateTime="2019-11-07"[^>]*>2019\. november 7\.<\/time>/i);
    for (const part of ["|Alkalmazás|", "|Második|", "|Szöveg.|"]) expect(textOf(entry(1))).toContain(part);
    expect(entry(1)).toMatch(/<h3[^>]*>Második<\/h3>/);
  });

  test("links to the pages of its apps, and not to projects that have none", () => {
    const links = [...entry(1).matchAll(/href="(\/[^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual(["/alkalmazasok/kek", "/alkalmazasok/ora"]);
    expect(entry(1)).not.toContain("old-docs");
    expect(textOf(entry(1))).toContain("Projektek");
    expect(textOf(entry(0))).not.toContain("Projektek");
  });

  test("has its note, or no trace of one", () => {
    expect(textOf(entry(1))).toContain("Nem biztos.");
    expect(textOf(entry(0))).not.toContain("Megjegyzés");
  });

  test("has its sources, the title in quotes inside the link", () => {
    expect(entry(0)).toMatch(/<a [^>]*href="https:\/\/example\.invalid\/a"[^>]*>„Cikk”<\/a>/);
    expect(entry(0)).toContain('rel="noreferrer"');
  });

  test("says when a source was read only if the page does not say it already", () => {
    expect(textOf(entry(0, "2026-12-14"))).not.toContain("olvasva");
    for (const day of ["2026-12-13", undefined]) expect(textOf(entry(0, day))).toContain("olvasva: 2026. december 14.");
  });

  test("shows text from the data as text", () => expect(entry(2)).not.toContain("<img"));
});

test("the day most sources were read on", () => {
  const read = (...days: string[]) => historyOf({ ...fixture, history: days.map((readOn) =>
    event({ sources: [{ title: "S", url: "https://example.invalid/a", readOn }] })) });
  expect(usualReadDay(read("2026-12-20", "2026-12-14", "2026-12-14"))).toBe("2026-12-14");
  expect(usualReadDay([])).toBeUndefined();
});
