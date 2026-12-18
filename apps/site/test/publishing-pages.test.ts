import { describe, expect, test } from "bun:test";
import { PAGES } from "@/lib/pages";
import { builtPage, builtRoutes } from "./built";

const REPO = "https://github.com/CsPS0/kreta-docs";

/** The text, the links and the form fields of a part of a built page. */
function read(route: string, part: "main" | "footer") {
  const links: string[] = [];
  const fields: string[] = [];
  let text = "";
  new HTMLRewriter()
    .on(`${part} a`, { element: (e) => void links.push(e.getAttribute("href") ?? "") })
    .on(`${part} form, ${part} input, ${part} textarea, ${part} select`, { element: (e) => void fields.push(e.tagName) })
    .on(part, { text: (t) => void (text += t.text) })
    .transform(builtPage(route));
  return { links, fields, text: text.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ") };
}

describe("the page of the real-account tool", () => {
  test("sits under Gyakorlószerver, which links to it, and not in the menu", () => {
    expect(PAGES.map((p) => p.href)).not.toContain("/gyakorloszerver/sajat-fiok");
    expect(read("/gyakorloszerver", "main").links).toContain("/gyakorloszerver/sajat-fiok");
    expect(read("/gyakorloszerver/sajat-fiok", "main").links).toContain("/gyakorloszerver");
  });

  const page = read("/gyakorloszerver/sajat-fiok", "main");

  test("names both ways to start it and every option", () => {
    for (const words of ["bun run real", "bun run real:check", "kreta-docs valodi", "kreta-docs ellenorzes", "--port", "--bovitmeny", "--vegpont"])
      expect(page.text).toContain(words);
  });

  test("says what it does and what it never does", () => {
    for (const words of [
      "Csak ezen a gépen fut",
      "A jelszavadat soha nem kéri",
      "a captchát és a kétlépcsős azonosítást is ott végzed el",
      "Csak olvas",
      "Ctrl+C-vel kilépve kijelentkezik a Krétából",
      "háromszor egymás után szerverhibát ad vagy nem válaszol",
      "a mobil, az e-ügyintézési és a DKT mobil csoport több forrásból ismert olvasó végpontjait",
      "Nincs benne érték, név, azonosító, darabszám vagy iskolakód",
    ])
      expect(page.text).toContain(words);
    expect(page.text).not.toMatch(/kikapcsol/i);
  });

  test("asks for nothing on the page", () => expect(page.fields).toEqual([]));

  test("--vegpont is shown as adding an endpoint, with an example it really adds", () => {
    const example = "mobile/sajat-igazolasok";
    expect(page.text).toContain(`# egy csak egy forrásból ismert végpont hozzávétele: kreta-docs ellenorzes --vegpont ${example}`);
    // packages/real/test/page-example.test.ts checks that the check really adds it
  });

  test("starts the program from its own folder, as a terminal needs it", () => {
    expect(page.text).toContain("./kreta-docs valodi");
    expect(page.text).toContain(".\\kreta-docs.exe valodi");
  });

  test("links the downloads", () => expect(page.links).toContain(`${REPO}/releases`));
});

describe("downloads and corrections", () => {
  test("the practice page names the program and links the downloads", () => {
    const practice = read("/gyakorloszerver", "main");
    expect(practice.text).toContain("./kreta-docs gyakorlo");
    expect(practice.text).toContain(".\\kreta-docs.exe gyakorlo");
    expect(practice.links).toContain(`${REPO}/releases`);
    expect(practice.text).not.toContain("amíg nem készül");
  });

  test("every page's footer says where to report a mistake", () => {
    for (const route of builtRoutes()) expect(read(route, "footer").links, route).toContain(`${REPO}/issues`);
  });
});
