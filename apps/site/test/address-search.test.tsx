import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AddressSearch, Found } from "@/components/AddressSearch";
import { buildIndex } from "@/lib/search";
import { endpoint, fixture } from "./fixture";

const ix = buildIndex(fixture);
const textOf = (html: string) => html.replace(/<wbr\/?>/g, "").replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");
const linksOf = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replaceAll("&amp;", "&"));
const found = (q: string, index = ix) => renderToStaticMarkup(<Found index={index} example={index.endpoints[0]} q={q} />);

describe("what is found", () => {
  test("without a question is the example", () => {
    expect(textOf(found(""))).toContain("Így áll össze egy cím:");
    expect(linksOf(found(""))).toEqual(["/vegpontok/mobile/lista-id", "/vegpontok"]);
  });

  test("without a question or an example says nothing", () =>
    expect(textOf(renderToStaticMarkup(<Found index={ix} q=" / " />))).toBe(`|Mind a ${ix.endpoints.length} végpont|`));

  test("is the best hit, taken apart, with a link to its page", () => {
    const html = found("https://idp.e-kreta.hu/connect/token?x=1");
    expect(textOf(html)).toContain("1 találat:");
    expect(html).toMatch(/<dl.*connect.*Belépő token.*<\/dl>/s);
    expect(linksOf(html)[0]).toBe("/vegpontok/idp/connect-token");
  });

  test("has at most four more hits, and a link to all of them", () => {
    const many = buildIndex({ ...fixture, endpoints: Array.from({ length: 9 }, (_, i) => endpoint(`web/x${i}`, `/x/${i}/elem`)) });
    expect(textOf(found("elem", many))).toContain("9 találat, a legjobb:");
    expect(linksOf(found("elem", many))).toHaveLength(6);
    expect(linksOf(found("elem", many)).at(-1)).toBe("/vegpontok?q=elem");
    expect(linksOf(found("x/ elem", many)).at(-1)).toBe("/vegpontok?q=x+elem");
  });

  test("five and fifty have the article they are spoken with", () => {
    const of = (n: number) => buildIndex({ ...fixture, endpoints: Array.from({ length: n }, (_, i) => endpoint(`web/x${i}`, `/x/${i}/elem`)) });
    expect(textOf(found("elem", of(5)))).toContain("Mind az 5 találat");
    expect(textOf(found("elem", of(50)))).toContain("Mind az 50 találat");
    expect(textOf(found("", of(5)))).toContain("Mind az 5 végpont");
  });

  test("from two hits on, links to the list with the same question, without its private parts", () => {
    expect(textOf(found("lista sajat"))).toContain("Mind a 3 találat");
    expect(linksOf(found("lista sajat")).at(-1)).toBe("/vegpontok?q=lista+sajat");
    expect(linksOf(found("https://anna:titok@x.e-kreta.hu/ellenorzo/v3/sajat/Lista?code=abc")).at(-1))
      .toBe("/vegpontok?q=%2Fellenorzo%2Fv3%2Fsajat%2FLista");
    expect(linksOf(found("belépő")).at(-1)).toBe("/vegpontok");
  });

  test("promises no hits behind a link that cannot carry the question", () => {
    const html = found("https://klik123.e-kreta.hu");
    expect(textOf(html)).toContain("3 találat");
    expect(linksOf(html).at(-1)).toBe("/vegpontok");
    expect(textOf(html)).toContain(`Mind a ${ix.endpoints.length} végpont`);
  });

  test("nothing found says what to try, and leads to the left-out addresses and to the list", () => {
    expect(textOf(found("xyzxyz"))).toContain("Nincs találat. Hagyd el a cím végéről az azonosítót, vagy keress egy szóra");
    expect(linksOf(found("xyzxyz"))).toEqual(["/kimaradt", "/vegpontok"]);
  });
});

test("the field has a label, works as a plain form and is hidden where scripts do not run", () => {
  const html = renderToStaticMarkup(<AddressSearch index={ix} example={ix.endpoints[0]} />);
  const id = /<input[^>]* id="([^"]+)"/.exec(html)?.[1];
  expect(html).toContain(`for="${id}"`);
  expect(html).toMatch(/<form[^>]*class="[^"]*needs-script/);
  expect(html).toMatch(/<form[^>]*action="\/vegpontok"/);
  expect(html).toMatch(/<input type="hidden" name="q" value=""/);
  expect(/<input[^>]* id="cim"[^>]*>/.exec(html)?.[0]).not.toContain("name=");
});
