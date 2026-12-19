import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { EndpointList, Results } from "@/components/EndpointList";
import { EndpointRow } from "@/components/EndpointRow";
import { NO_FILTERS, applyFilters } from "@/lib/filters";
import { GROUPS } from "@/lib/groups";
import { buildIndex } from "@/lib/search";
import { endpoint, fixture, operation } from "./fixture";

const ix = buildIndex(fixture);
const entryOf = (id: string) => ix.endpoints.find((e) => e.id === id)!;
const textOf = (html: string) => html.replace(/<wbr\/?>/g, "").replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");
const marksOf = (html: string) => [...html.matchAll(/<mark[^>]*>(.*?)<\/mark>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ""));
const row = (id: string, q = "") => renderToStaticMarkup(<EndpointRow entry={entryOf(id)} q={q} />);
const results = (q: string) => renderToStaticMarkup(
  <Results endpoints={applyFilters(ix, { ...NO_FILTERS, q }).endpoints} q={q} onClear={() => {}} />);

describe("a row", () => {
  test("leads to the endpoint's page", () => expect(row("mobile/lista-id")).toContain('href="/vegpontok/mobile/lista-id"'));

  test("without a title has the address, every method, the confidence and the projects", () =>
    expect(textOf(row("mobile/lista-id"))).toBe("|GET|DELETE|/|ellenorzo/|v3/|sajat|/|Lista/|{}|több forrás|hívja:\u00a00|"));

  test("with a title has it above the address", () => {
    const text = textOf(row("idp/connect-token"));
    expect(text).toContain("Belépő token");
    expect(text.indexOf("Belépő token")).toBeLessThan(text.indexOf("connect"));
  });

  test("says when no project is known", () => expect(textOf(row("mobile/lista-osszes"))).toContain("csak leírás"));

  test("marks what was searched for, in the title and in both parts of the address", () => {
    expect(marksOf(row("mobile/lista-osszes", "oszi osszes"))).toEqual(["Őszi", "Osszes"]);
    expect(marksOf(row("mobile/lista-osszes")).length).toBe(0);
    expect(marksOf(row("mobile/lista-id", "https://klik1.e-kreta.hu/ellenorzo/v3/sajat/Lista/5")).join(""))
      .toBe("/ellenorzo/v3/sajat/Lista/{}");
    expect(marksOf(row("mobile/lista", "jat/lis")).join("")).toBe("jat/Lis");
  });

  test("shows text from the data as text", () => {
    const [entry] = buildIndex({ ...fixture, endpoints: [
      endpoint("web/x", "/<script>x</script>", [], { title: "<img src=x>", operations: [operation("GET", "read")] }),
    ] }).endpoints;
    for (const q of ["", "script", "<img"])
      expect(renderToStaticMarkup(<EndpointRow entry={entry!} q={q} />)).not.toMatch(/<(script|img)/);
  });
});

describe("the results", () => {
  test("stand under their group, in the site's order, without empty groups", () => {
    const headings = [...results("").matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1]);
    expect(headings).toEqual([GROUPS.mobile.name, GROUPS.idp.name, GROUPS.teacher.name]);
    expect(results("token")).not.toContain(GROUPS.mobile.name);
  });

  test("nothing found offers to clear the filters", () => {
    expect(results("xyzxyz")).toMatch(/<button[^>]*>Szűrők törlése<\/button>/);
    expect(results("token")).not.toContain("<button");
  });
});

describe("the list before React starts", () => {
  const html = renderToStaticMarkup(<EndpointList index={ix} />);

  test("has every endpoint", () => {
    for (const { id } of ix.endpoints) expect(html).toContain(`href="/vegpontok/${id}"`);
    expect(textOf(html)).toContain(`Mind a ${ix.endpoints.length} végpont`);
  });

  test("says five with its article", () => {
    const five = buildIndex({ ...fixture, endpoints: fixture.endpoints.slice(0, 5) });
    expect(textOf(renderToStaticMarkup(<EndpointList index={five} />))).toContain("Mind az 5 végpont");
  });

  test("has the heading before the filters, and the message inside the live region", () => {
    expect(html.indexOf("<h1")).toBeLessThan(html.indexOf("<form"));
    expect(html).toMatch(/<div role="status"[^>]*><p[^>]*>Mind a/);
  });

  test("says Csoport once at every width: the button on phones, the legend elsewhere", () => {
    expect(html).toMatch(/<legend class="[^"]*max-lg:hidden[^"]*">Csoport<\/legend>/);
    expect(html).toMatch(/<button[^>]*class="[^"]*lg:hidden[^"]*"/);
    expect(html.match(/Csoport/g)).toHaveLength(2);
  });

  test("has a name for every control", () => {
    const ids = [...html.matchAll(/<(?:input|select)[^>]* id="([^"]+)"/g)].map((m) => m[1]!);
    expect(ids).toHaveLength(4);
    for (const id of ids) expect(html).toContain(`for="${id}"`);
    expect(html).toMatch(/<form[^>]*aria-label="[^"]+"/);
  });

  test("offers no control where scripts do not run", () => {
    expect(html).toMatch(/<form[^>]*class="[^"]*needs-script/);
    expect(html.replace(/<form.*<\/form>/s, "")).not.toMatch(/<(input|select|button)/);
  });
});
