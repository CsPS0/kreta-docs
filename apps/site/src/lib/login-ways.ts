import type { App, LoginWay } from "@kreta-docs/schema";

/** The apps with a known login by the way they sign in. An app with several ways stands at each of them. */
export function loginWays(apps: readonly App[]): Record<LoginWay, App[]> {
  const at = (way: LoginWay) => apps.filter((a) => a.loginWays?.includes(way));
  return { page: at("page"), form: at("form"), password: at("password"), web: at("web"), other: at("other") };
}
