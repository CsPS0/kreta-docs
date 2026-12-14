import { afterEach, beforeEach, expect, test } from "bun:test";
import { currentQuery, replaceQuery, subscribeToQuery } from "@/lib/address-bar";

const BROWSER = ["location", "history", "addEventListener", "removeEventListener"] as const;
const before = BROWSER.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);

let location: { pathname: string; search: string };
let refuses: boolean;

beforeEach(() => {
  location = { pathname: "/vegpontok", search: "" };
  refuses = false;
  const history = {
    replaceState(_state: unknown, _title: string, url: string) {
      if (refuses) throw new Error("too many calls");
      location.search = new URL(url, "https://site.example/").search;
    },
  };
  const browser = { location, history, addEventListener() {}, removeEventListener() {} };
  for (const name of BROWSER) Object.defineProperty(globalThis, name, { configurable: true, value: browser[name] });
  currentQuery();
});

afterEach(() => {
  for (const [name, descriptor] of before) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

test("a change is in the address and told to listeners", () => {
  let told = 0;
  const stop = subscribeToQuery(() => void told++);
  replaceQuery("?q=a");
  expect({ told, query: currentQuery(), address: location.search }).toEqual({ told: 1, query: "?q=a", address: "?q=a" });
  stop();
  replaceQuery("");
  expect({ told, query: currentQuery(), address: location.search }).toEqual({ told: 1, query: "", address: "" });
});

test("typing goes on when the browser refuses to change the address", () => {
  replaceQuery("?q=a");
  refuses = true;
  replaceQuery("?q=ab");
  expect(currentQuery()).toBe("?q=ab");
  refuses = false;
  replaceQuery("?q=ab");
  expect(location.search).toBe("?q=ab");
});

test("a new address wins over what was typed before", () => {
  replaceQuery("?q=a");
  location.search = "?csoport=idp";
  expect(currentQuery()).toBe("?csoport=idp");
  location.search = "";
  expect(currentQuery()).toBe("");
});
