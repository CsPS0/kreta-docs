import { expect, test } from "bun:test";
import type { App } from "@kreta-docs/schema";
import { getData } from "@/lib/data";
import { loginWays } from "@/lib/login-ways";

const app = (slug: string, ways?: App["loginWays"]) => ({ slug, name: slug, loginWays: ways }) as App;
const slugs = (apps: readonly App[]) => apps.map((a) => a.slug);

test("an app stands at every way it has, and one without a known login nowhere", () => {
  const ways = loginWays([
    app("webview", ["page"]), app("both", ["page", "form"]), app("password", ["password"]),
    app("cookies", ["web"]), app("none", ["other"]), app("silent"),
  ]);
  expect(slugs(ways.page)).toEqual(["webview", "both"]);
  expect(slugs(ways.form)).toEqual(["both"]);
  expect(slugs(ways.password)).toEqual(["password"]);
  expect(slugs(ways.web)).toEqual(["cookies"]);
  expect(slugs(ways.other)).toEqual(["none"]);
});

test("the ways in the data fit what the code of the apps calls", () => {
  const { apps, endpoints } = getData();
  const ways = loginWays(apps);
  const calling = (id: string) =>
    new Set(endpoints.find((e) => e.id === id)?.usage.filter((u) => u.state === "called").map((u) => u.app));
  const started = calling("idp/connect-authorize");
  const opened = calling("idp/account-login");
  const tokens = calling("idp/connect-token");

  expect(slugs(ways.page)).toEqual(expect.arrayContaining(["firka", "pala", "radir", "tinta"]));
  // These put a form of their own in front of the user, also where the request goes out from Kréta's page.
  for (const slug of ["folio", "folio-extension", "firka-extension"]) expect(slugs(ways.page)).not.toContain(slug);
  expect(slugs(ways.form)).toContain("folio");
  for (const slug of slugs(ways.page)) expect({ slug, seen: started.has(slug) || opened.has(slug) }).toEqual({ slug, seen: true });
  // rsfilc has no login call of its own, it signs in through ekreta-rs.
  for (const slug of slugs(ways.form).filter((s) => s !== "rsfilc")) expect({ slug, seen: tokens.has(slug) }).toEqual({ slug, seen: true });
  // These send the password to the token address when their form fails, so they stand at three ways.
  const fallback = ["kreta-plusz", "kretaplusz", "weboldal"];
  for (const way of [ways.page, ways.form, ways.password]) expect(slugs(way)).toEqual(expect.arrayContaining(fallback));
  for (const slug of slugs(ways.password).filter((s) => !fallback.includes(s))) expect({ slug, seen: started.has(slug) || opened.has(slug) }).toEqual({ slug, seen: false });
});
