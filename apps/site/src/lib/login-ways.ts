import type { App } from "@kreta-docs/schema";

/** How an app signs in, read from the words of its `login` text, which names every way it has. */
const WAYS = {
  /** The user signs in on Kréta's own page. */
  page: /(webnézetben|ablakban|böngészőben) nyitja meg a Kréta|(webnézetben|böngészőben) lép be|lehet lépni a Kréta oldalán/i,
  /** The app asks for the password and fills in Kréta's login page itself. */
  form: /(megy végig|végigmegy) a Kréta belépő oldalán|saját űrlapon adja meg/i,
  /** A token for a name and a password, without the login page. */
  password: /jelszavas belépés|\/idp\/api\/v1\/Token|iskolánkénti címen/i,
  /** The web portal of the school, with cookies. */
  web: /iskola webes felületére/i,
} as const;

export type LoginWay = keyof typeof WAYS | "other";

/** The apps with a known login by the way they sign in. An app with two ways stands at both. */
export function loginWays(apps: readonly App[]): Record<LoginWay, App[]> {
  const known = apps.filter((a) => a.login !== undefined);
  const at = (way: keyof typeof WAYS) => known.filter((a) => WAYS[way].test(a.login!));
  return {
    page: at("page"), form: at("form"), password: at("password"), web: at("web"),
    other: known.filter((a) => !Object.values(WAYS).some((words) => words.test(a.login!))),
  };
}
