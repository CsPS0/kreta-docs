import type { Answerer } from "../handler.ts";
import type { Practice } from "../practice.ts";
import { createLoginState, registerAuthorizeAnswerers, type LoginState } from "./authorize.ts";
import { registerDiscoveryAndSearchAnswerers } from "./school-search.ts";
import { registerTokenAnswerers } from "./token-request.ts";

export { fixedTokens, readToken, signToken } from "./tokens.ts";
export { escapeHtml, renderLoginPage, renderLogoutPage, renderOauthRedirectPage } from "./page.ts";

/** Builds all IDP and school-search answerers plus shared login state for a practice server instance. */
export function createLoginModule(
  practice: Practice,
  realNow: () => Date,
): { answerers: Map<string, Answerer>; state: LoginState } {
  const answerers = new Map<string, Answerer>();
  const state = createLoginState();
  registerAuthorizeAnswerers(answerers, practice, state, realNow);
  registerTokenAnswerers(answerers, practice, state, realNow);
  registerDiscoveryAndSearchAnswerers(answerers, practice);
  return { answerers, state };
}

/** Builds all IDP and school-search answerers for a practice server instance. */
export function createLoginAnswerers(practice: Practice, realNow: () => Date): Map<string, Answerer> {
  return createLoginModule(practice, realNow).answerers;
}
