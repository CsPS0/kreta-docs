import { expect, test } from "bun:test";
import type { App } from "@kreta-docs/schema";
import { getData } from "@/lib/data";
import { loginWays } from "@/lib/login-ways";

const app = (slug: string, login?: string) => ({ slug, name: slug, login }) as App;
const slugs = (apps: readonly App[]) => apps.map((a) => a.slug);

test("an app stands at every way its text names, and one without a known way at 'other'", () => {
  const ways = loginWays([
    app("webview", "Webnézetben nyitja meg a Kréta belépő oldalát, és PKCE értékkel váltja tokenre a kapott kódot."),
    app("both", "Saját űrlapján kéri a nevet és a jelszót, majd ezekkel végigmegy a Kréta belépő oldalán. Kézzel is be lehet lépni a Kréta oldalán."),
    app("password", "Jelszavas belépés: névvel és jelszóval kér tokent."),
    app("cookies", "Az iskola webes felületére lép be, és sütikkel dolgozik."),
    app("none", "Nincs saját belépése."),
    app("silent"),
  ]);
  expect(slugs(ways.page)).toEqual(["webview", "both"]);
  expect(slugs(ways.form)).toEqual(["both"]);
  expect(slugs(ways.password)).toEqual(["password"]);
  expect(slugs(ways.web)).toEqual(["cookies"]);
  expect(slugs(ways.other)).toEqual(["none"]);
});

test("the texts of the data fit what the code of the apps calls", () => {
  const { apps, endpoints } = getData();
  const ways = loginWays(apps);
  const calling = (id: string) =>
    new Set(endpoints.find((e) => e.id === id)?.usage.filter((u) => u.state === "called").map((u) => u.app));
  const started = calling("idp/connect-authorize");
  const opened = calling("idp/account-login");
  const tokens = calling("idp/connect-token");

  expect(slugs(ways.page)).toEqual(expect.arrayContaining(["firka", "pala", "radir", "tinta"]));
  for (const slug of slugs(ways.page)) expect({ slug, seen: started.has(slug) || opened.has(slug) }).toEqual({ slug, seen: true });
  // rsfilc has no login call of its own, it signs in through ekreta-rs.
  for (const slug of slugs(ways.form).filter((s) => s !== "rsfilc")) expect({ slug, seen: tokens.has(slug) }).toEqual({ slug, seen: true });
  for (const slug of slugs(ways.password)) expect({ slug, seen: started.has(slug) || opened.has(slug) }).toEqual({ slug, seen: false });
  expect(ways.other.length).toBeLessThan(6);
});
