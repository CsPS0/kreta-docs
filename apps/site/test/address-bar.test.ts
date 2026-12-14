import { afterEach, beforeEach, expect, test } from "bun:test";
import { currentQuery, replaceQuery, subscribeToQuery } from "@/lib/address-bar";
import { openBrowser } from "./browser";

let browser: ReturnType<typeof openBrowser>;

beforeEach(() => {
  browser = openBrowser("/vegpontok");
  currentQuery();
});
afterEach(() => browser.close());

test("a change is in the address and told to listeners", () => {
  let told = 0;
  const stop = subscribeToQuery(() => void told++);
  replaceQuery("?q=a", "?q=a");
  expect({ told, query: currentQuery(), address: browser.location.search }).toEqual({ told: 1, query: "?q=a", address: "?q=a" });
  stop();
  replaceQuery("", "");
  expect({ told, query: currentQuery(), address: browser.location.search }).toEqual({ told: 1, query: "", address: "" });
});

test("the address may say less than what is kept here", () => {
  replaceQuery("?q=a?code=1", "?q=a");
  expect({ query: currentQuery(), address: browser.location.search }).toEqual({ query: "?q=a?code=1", address: "?q=a" });
});

test("what is kept here is forgotten when nobody listens any more", () => {
  const stop = subscribeToQuery(() => {});
  replaceQuery("?q=a?code=1", "?q=a");
  stop();
  expect(currentQuery()).toBe("?q=a");
});

test("typing goes on when the browser refuses to change the address", () => {
  replaceQuery("?q=a", "?q=a");
  browser.limits.refuses = true;
  replaceQuery("?q=ab", "?q=ab");
  expect(currentQuery()).toBe("?q=ab");
  browser.limits.refuses = false;
  replaceQuery("?q=ab", "?q=ab");
  expect(browser.location.search).toBe("?q=ab");
});

test("a new address wins over what was typed before", () => {
  replaceQuery("?q=a", "?q=a");
  browser.push("/vegpontok?csoport=idp");
  expect(currentQuery()).toBe("?csoport=idp");
  browser.push("/vegpontok");
  expect(currentQuery()).toBe("");
});
