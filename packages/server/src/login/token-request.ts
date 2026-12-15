import { createHash, randomBytes } from "node:crypto";
import { jsonAnswer } from "../answer.ts";
import type { Answerer, Call } from "../handler.ts";
import type { Practice } from "../practice.ts";
import type { LoginState } from "./authorize.ts";
import { signIdToken, signToken } from "./tokens.ts";

const DEFAULT_SCOPE = "openid email offline_access kreta-ellenorzo-webapi.public";

function s256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function invalidGrant(): Response {
  return jsonAnswer({ error: "invalid_grant" }, 400);
}

function issueTokenResponse(
  state: LoginState,
  account: Practice["accounts"][number],
  clientId: string,
  scope: string,
  realNow: Date,
  nonce?: string,
  isRefresh = false,
): Response {
  const refreshToken = randomBytes(24).toString("base64url");
  state.refreshTokens.set(refreshToken, { account, clientId, scope });
  const accessToken = signToken(account, realNow);
  if (isRefresh) state.refreshedTokens.add(accessToken);

  return jsonAnswer({
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: 1800,
    token_type: "Bearer",
    scope,
    id_token: signIdToken(account, realNow, nonce),
  });
}

export function registerTokenAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  state: LoginState,
  realNow: () => Date,
): void {
  map.set("POST idp/connect-token", async (call: Call) => {
    const form = new URLSearchParams(await call.request.text());
    const grantType = form.get("grant_type") ?? "";
    const clientId = form.get("client_id") ?? "";
    const now = realNow();

    if (grantType === "authorization_code") {
      const code = form.get("code") ?? "";
      const codeVerifier = form.get("code_verifier") ?? "";
      const redirectUri = form.get("redirect_uri") ?? "";

      const entry = state.authCodes.get(code);
      if (entry) state.authCodes.delete(code);

      if (
        !entry ||
        now.getTime() > entry.expiresAt ||
        entry.clientId !== clientId ||
        entry.redirectUri !== redirectUri
      ) {
        return invalidGrant();
      }
      if (entry.codeChallenge) {
        if (entry.codeChallengeMethod !== "S256" || s256(codeVerifier) !== entry.codeChallenge) {
          return invalidGrant();
        }
      }

      return issueTokenResponse(state, entry.account, clientId, entry.scope, now, entry.nonce);
    }

    if (grantType === "refresh_token") {
      if (call.situation === "frissites-elutasitva") {
        return invalidGrant();
      }
      const token = form.get("refresh_token") ?? "";
      // Synchronously read and delete before any work so concurrent refreshes stay single-use.
      const entry = state.refreshTokens.get(token);
      if (entry) state.refreshTokens.delete(token);

      if (!entry) return invalidGrant();
      // a refresh token belongs to the client it was given to
      if (clientId && clientId !== entry.clientId) return invalidGrant();
      const instituteCode = form.get("institute_code") ?? "";
      if (instituteCode !== "" && instituteCode.toLowerCase() !== "gyakorloiskola") {
        return invalidGrant();
      }
      return issueTokenResponse(state, entry.account, clientId || entry.clientId, entry.scope, now, undefined, call.situation === "lejart-token");
    }

    if (grantType === "password") {
      const userName = form.get("userName") ?? form.get("username") ?? "";
      const password = form.get("password") ?? "";
      const instituteCode = form.get("institute_code") ?? form.get("InstituteCode") ?? "";
      const account = practice.accounts.find(
        (a) =>
          a.user === userName &&
          a.password === password &&
          (instituteCode === "" || instituteCode.toLowerCase() === "gyakorloiskola"),
      );
      if (!account) return invalidGrant();
      return issueTokenResponse(state, account, clientId, form.get("scope") || DEFAULT_SCOPE, now);
    }

    return jsonAnswer({ error: "unsupported_grant_type" }, 400);
  });

  map.set("POST idp/connect-revocation", async (call: Call) => {
    const form = new URLSearchParams(await call.request.text());
    const token = form.get("token") ?? form.get("refresh_token") ?? "";
    if (token) state.refreshTokens.delete(token);
    return new Response(null, { status: 200 });
  });
}
