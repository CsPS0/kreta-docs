import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { act, type ReactNode } from "react";
import { AddressSearch } from "@/components/AddressSearch";
import { EndpointList } from "@/components/EndpointList";
import { buildIndex } from "@/lib/search";
import { openBrowser, type FakeNode } from "./browser";
import { fixture } from "./fixture";

const ix = buildIndex(fixture);
const GRADES = 'curl -H "Authorization: Bearer abc" "https://anna:titok@x.e-kreta.hu/ellenorzo/v3/sajat/Lista/123?code=abc"';

let browser: ReturnType<typeof openBrowser>;
let page: FakeNode;
let show: (node: ReactNode) => Promise<void>;
let leave: () => Promise<void>;

/** Does something and waits for React, and for the short timer of next/link that comes after new links. */
async function settled(doIt: () => unknown) {
  await act(async () => void doIt());
  await act(() => Bun.sleep(5));
}

async function open(address: string) {
  browser = openBrowser(address);
  const { createRoot } = await import("react-dom/client");
  page = browser.document.body.appendChild(browser.document.createElement("div"));
  const root = createRoot(page as unknown as Element);
  show = (node) => settled(() => root.render(node));
  leave = () => settled(() => root.unmount());
}

/**
 * The list under the router, whose hooks get the address it knows. The list itself is always the same element:
 * then React draws only those again that use the hooks, as it does in the app when a link changes the address.
 */
const theList = <EndpointList index={ix} />;
const list = () => (
  <SearchParamsContext.Provider value={new URLSearchParams(browser.location.search)}>{theList}</SearchParamsContext.Provider>
);

const field = (id: string) => [...page.all("input"), ...page.all("select")].find((e) => e.getAttribute("id") === id)!;
const status = () => page.all("div").find((e) => e.getAttribute("role") === "status")!.textContent;
const rows = () => page.all("li").length;

async function type(id: string, value: string) {
  const node = field(id);
  node.value = value;
  await settled(() => node.fire(node.localName === "select" ? "change" : "input"));
}

async function choose(id: string, value: string) {
  const node = field(id);
  for (const option of node.options) option.selected = option.value === value || option.getAttribute("value") === value;
  await type(id, value);
}

async function press(node: FakeNode) {
  await settled(() => node.fire("click"));
}

beforeEach(() => open("/vegpontok"));
afterEach(async () => {
  await leave();
  browser.close();
});

describe("a change in the list", () => {
  beforeEach(() => show(list()));

  test("of the text is in the address and narrows the rows", async () => {
    expect(rows()).toBe(6);
    await type("kereses", "token");
    expect(browser.location.search).toBe("?q=token");
    expect(field("kereses").value).toBe("token");
    expect(rows()).toBe(1);
  });

  test("of every other filter is in the address too, and keeps the others", async () => {
    await type("kereses", "lista");
    await choose("app", "ora");
    await choose("forras", "multiple");
    await choose("hatas", "write");
    const mobile = page.all("label").find((e) => e.textContent.startsWith("Mobil API"))!.all("input")[0]!;
    mobile.checked = true;
    await press(mobile);
    expect(browser.location.search).toBe("?q=lista&app=ora&forras=multiple&hatas=write&csoport=mobile");
    expect(rows()).toBe(1);
  });

  test("with pasted code leaves the code in the field, and only a clean address in the page's address", async () => {
    await type("kereses", GRADES);
    expect(field("kereses").value).toBe(GRADES);
    expect(new URLSearchParams(browser.location.search).get("q")).toBe("x.e-kreta.hu/ellenorzo/v3/sajat/Lista/{}");
    expect(page.all("a")[0]!.getAttribute("href")).toBe("/vegpontok/mobile/lista-id");
    await choose("app", "ora");
    expect(field("kereses").value).toBe(GRADES);
    expect(browser.location.search).not.toMatch(/abc|anna|titok|123|Bearer|curl/i);
  });

  test("that the browser refused is written when the field is left", async () => {
    browser.limits.refuses = true;
    await type("kereses", "token");
    expect({ address: browser.location.search, rows: rows() }).toEqual({ address: "", rows: 1 });
    browser.limits.refuses = false;
    await settled(() => field("kereses").fire("focusout"));
    expect(browser.location.search).toBe("?q=token");
  });

  test("clearing empties the address and the field, and puts the focus there", async () => {
    await type("kereses", "xyzxyz");
    expect(rows()).toBe(0);
    expect(status()).toContain("Nincs találat");
    await press(page.all("button").find((b) => b.textContent === "Szűrők törlése")!);
    expect({ address: browser.location.search, text: field("kereses").value, rows: rows() }).toEqual({ address: "", text: "", rows: 6 });
    expect(browser.document.activeElement).toBe(field("kereses"));
  });
});

describe("the address is read", () => {
  test("when the list is opened", async () => {
    browser.push("/vegpontok?q=token&csoport=idp");
    await show(list());
    expect({ text: field("kereses").value, rows: rows() }).toEqual({ text: "token", rows: 1 });
  });

  test("again after Back", async () => {
    await show(list());
    await type("kereses", "token");
    browser.push("/vegpontok?q=lista");
    await show(list());
    await settled(() => browser.back());
    expect({ text: field("kereses").value, rows: rows() }).toEqual({ text: "token", rows: 1 });
  });

  test("again when a link of the menu opens the bare list", async () => {
    await show(list());
    await type("kereses", "token");
    browser.push("/vegpontok");
    await show(list());
    expect({ text: field("kereses").value, rows: rows() }).toEqual({ text: "", rows: 6 });
  });

  test("and nothing typed before comes back with a later visit", async () => {
    await show(list());
    await type("kereses", "https://anna:titok");
    expect(browser.location.search).toBe("");
    await show(null);
    await show(list());
    expect(field("kereses").value).toBe("");
  });
});

test("the rows are not drawn again when nothing about them changed", async () => {
  let read = 0;
  const [entry, ...others] = ix.endpoints;
  const counting = Object.defineProperty({ ...entry! }, "methods", { get: () => (read++, entry!.methods) });
  const counted = { ...ix, endpoints: [counting, ...others] };
  await show(<EndpointList index={counted} />);
  expect(read).toBeGreaterThan(0);
  read = 0;
  await show(<EndpointList index={counted} />);
  expect(read).toBe(0);
});

describe("the field of the home page", () => {
  beforeEach(() => show(<AddressSearch index={ix} example={ix.endpoints[0]} />));

  test("sends only a clean address with Enter", async () => {
    const sent = () => page.all("input").filter((e) => e.name !== "").map((e) => [e.name, e.value]);
    expect(sent()).toEqual([["q", ""]]);
    await type("cim", GRADES);
    expect(field("cim").value).toBe(GRADES);
    expect(sent()).toEqual([["q", "x.e-kreta.hu/ellenorzo/v3/sajat/Lista/{}"]]);
    expect(page.all("a")[0]!.getAttribute("href")).toBe("/vegpontok/mobile/lista-id");
  });
});
