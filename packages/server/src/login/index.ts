import type { Answerer } from "../handler.ts";
import type { Practice } from "../practice.ts";
import { createLoginState, registerAuthorizeAnswerers } from "./authorize.ts";
import { registerDiscoveryAndSearchAnswerers } from "./school-search.ts";
import { registerTokenAnswerers } from "./token-request.ts";

export { fixedTokens, readToken, signToken } from "./tokens.ts";
export { escapeHtml, renderLoginPage, renderLogoutPage, renderOauthRedirectPage } from "./page.ts";

/** Builds all IDP and school-search answerers for a practice server instance. */
export function createLoginAnswerers(practice: Practice, realNow: () => Date): Map<string, Answerer> {
  const map = new Map<string, Answerer>();
  const state = createLoginState();
  registerAuthorizeAnswerers(map, practice, state, realNow);
  registerTokenAnswerers(map, practice, state, realNow);
  registerDiscoveryAndSearchAnswerers(map, practice);
  return map;
}
