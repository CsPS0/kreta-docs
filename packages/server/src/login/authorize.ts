import { randomBytes } from "node:crypto";
import { practiceError } from "../answer.ts";
import type { Answerer, Call } from "../handler.ts";
import type { Account, Practice } from "../practice.ts";
import { renderLogin200Page, renderLoginPage, renderLogoutPage, renderTwoFactorPage } from "./page.ts";

export const FIXED_KRETA_REDIRECTS = new Set([
  "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect",
  "https://mobil.e-kreta.hu/ellenorzo-guardian/prod/oauthredirect",
]);

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
/** Schemes that open something other than an app: never a return address. */
const NOT_APP_SCHEMES = new Set([
  "http:", "https:", "javascript:", "data:", "vbscript:", "file:", "intent:", "ftp:", "ws:", "wss:", "blob:", "about:",
  "mailto:", "tel:", "sms:", "filesystem:", "view-source:", "jar:", "chrome:", "chrome-extension:", "moz-extension:",
  "edge:", "ldap:", "gopher:", "news:", "ssh:", "sftp:", "smb:", "git:",
]);
const KRETA_HOST = /(^|\.)(e-kreta|ekreta)\.hu\.?$/i;
const APP_SCHEME = /^[a-z][a-z0-9+.-]*:$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

export type AuthCodeEntry = {
  account: Account;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  scope: string;
  nonce?: string;
  expiresAt: number;
};

export type RefreshEntry = {
  account: Account;
  clientId: string;
  scope: string;
};

export type SessionEntry = {
  account: Account;
  pending2fa?: boolean;
};

export type LoginState = {
  sessions: Map<string, SessionEntry>;
  authCodes: Map<string, AuthCodeEntry>;
  refreshTokens: Map<string, RefreshEntry>;
  refreshedTokens: Set<string>;
};

export function createLoginState(): LoginState {
  return {
    sessions: new Map(),
    authCodes: new Map(),
    refreshTokens: new Map(),
    refreshedTokens: new Set(),
  };
}

export function isAllowedRedirectUri(raw: string | null | undefined): boolean {
  if (!raw) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (FIXED_KRETA_REDIRECTS.has(`${parsed.origin}${parsed.pathname}`)) {
    return true;
  }
  if (parsed.protocol === "http:" || parsed.protocol === "https:") {
    return LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  }
  // an app scheme, but never one that names a Kréta host: it could open the real return address
  const scheme = parsed.protocol.toLowerCase();
  return APP_SCHEME.test(scheme) && !NOT_APP_SCHEMES.has(scheme) && !KRETA_HOST.test(parsed.hostname);
}

function readCookies(header: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies.set(key, val);
  }
  return cookies;
}

/** The login's next step: only the callback of this server, with the request's prefixes; anything else is "<base>/". */
export function callbackTarget(raw: string | null | undefined, base: string): string {
  const home = `${base}/`;
  if (!raw || CONTROL.test(raw) || raw.includes("\\")) return home;
  const path = base && raw.toLowerCase().startsWith(`${base.toLowerCase()}/`) ? raw.slice(base.length) : raw;
  return /^\/connect\/authorize\/callback(\?|$)/i.test(path) ? `${base}${path}` : home;
}

function clientIdFromReturnUrl(returnUrl: string): string {
  const safe = callbackTarget(returnUrl, "");
  if (safe === "/") return "";
  try {
    return new URL(safe, "http://127.0.0.1").searchParams.get("client_id") ?? "";
  } catch {
    return "";
  }
}

function appendQueryParams(rawUri: string, code: string, state: string | null): string {
  const url = new URL(rawUri);
  url.searchParams.set("code", code);
  if (state !== null) url.searchParams.set("state", state);
  return url.toString();
}

function htmlResponse(html: string, status = 200, headers?: ConstructorParameters<typeof Headers>[0]): Response {
  const h = new Headers(headers);
  h.set("Content-Type", "text/html; charset=utf-8");
  return new Response(html, { status, headers: h });
}

export function registerAuthorizeAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  state: LoginState,
  realNow: () => Date,
): void {
  map.set("GET idp/connect-authorize", (call: Call) => {
    const redirectUri = call.query.get("redirect_uri");
    if (!isAllowedRedirectUri(redirectUri)) {
      return practiceError(400, "ervenytelen-visszateresi-cim", "A megadott visszatérési cím (redirect_uri) nem engedélyezett.");
    }
    // Kréta's rule is not known: PKCE may be left out, but if it is sent, only S256 is accepted
    const method = call.query.get("code_challenge_method");
    if (method !== null && method !== "S256") {
      return practiceError(400, "ervenytelen-pkce", "A code_challenge_method értéke csak S256 lehet.");
    }
    const callbackPath = `${call.base}/connect/authorize/callback?${call.query.toString()}`;
    const location = `${call.base}/Account/Login?ReturnUrl=${encodeURIComponent(callbackPath)}`;
    return new Response(null, { status: 302, headers: { Location: location } });
  });

  map.set("GET idp/account-login", (call: Call) => {
    const returnUrl = call.query.get("ReturnUrl") ?? call.query.get("returnUrl") ?? "";
    const csrf = randomBytes(16).toString("base64url");
    const html = renderLoginPage({
      accounts: practice.accounts,
      returnUrl,
      clientId: clientIdFromReturnUrl(returnUrl),
      csrfToken: csrf,
      action: `${call.base}/Account/Login`,
    });
    return htmlResponse(html, 200, {
      "Set-Cookie": `__RequestVerificationToken=${csrf}; Path=/; HttpOnly; SameSite=Lax`,
    });
  });

  map.set("POST idp/account-login", async (call: Call) => {
    const rawBody = await call.request.text();
    const form = new URLSearchParams(rawBody);
    const userName = form.get("UserName") ?? "";
    const password = form.get("Password") ?? "";
    const instituteCode = form.get("InstituteCode") ?? "";
    const rawReturnUrl = form.get("ReturnUrl") ?? call.query.get("ReturnUrl") ?? call.query.get("returnUrl") ?? "";
    const clientId = form.get("ClientId") ?? clientIdFromReturnUrl(rawReturnUrl);

    const account = practice.accounts.find(
      (a) =>
        a.user === userName &&
        a.password === password &&
        (instituteCode === "" || instituteCode.toLowerCase() === "gyakorloiskola"),
    );

    if (!account) {
      const csrf = randomBytes(16).toString("base64url");
      const html = renderLoginPage({
        accounts: practice.accounts,
        returnUrl: rawReturnUrl,
        clientId,
        csrfToken: csrf,
        action: `${call.base}/Account/Login`,
        error: "Hibás felhasználónév, jelszó vagy intézménykód. Csak a gyakorló fiókok használhatók.",
      });
      return htmlResponse(html, 200, {
        "Set-Cookie": `__RequestVerificationToken=${csrf}; Path=/; HttpOnly; SameSite=Lax`,
      });
    }

    const sessionId = randomBytes(24).toString("base64url");
    const target = callbackTarget(rawReturnUrl, call.base);

    if (call.situation === "ketfaktor") {
      state.sessions.set(sessionId, { account, pending2fa: true });
      const twoFaUrl = `${call.base}/account/loginwithtwofactor?ReturnUrl=${encodeURIComponent(target)}`;
      return new Response(null, {
        status: 302,
        headers: {
          Location: twoFaUrl,
          "Set-Cookie": `gyakorlo_session=${sessionId}; Path=/; HttpOnly; SameSite=Lax`,
        },
      });
    }

    state.sessions.set(sessionId, { account });

    if (call.situation === "belepes-200") {
      return htmlResponse(renderLogin200Page(target), 200, {
        "Set-Cookie": `gyakorlo_session=${sessionId}; Path=/; HttpOnly; SameSite=Lax`,
      });
    }

    return new Response(null, {
      status: 302,
      headers: {
        Location: target,
        "Set-Cookie": `gyakorlo_session=${sessionId}; Path=/; HttpOnly; SameSite=Lax`,
      },
    });
  });

  map.set("GET idp/account-loginwithtwofactor", (call: Call) => {
    if (call.situation !== "ketfaktor") {
      return practiceError(501, "nem-ismert", "A kétfaktoros belépés csak a megfelelő helyzetben érhető el.");
    }
    const returnUrl = call.query.get("ReturnUrl") ?? call.query.get("returnUrl") ?? "";
    const csrf = randomBytes(16).toString("base64url");
    const html = renderTwoFactorPage({
      returnUrl,
      clientId: clientIdFromReturnUrl(returnUrl),
      csrfToken: csrf,
      action: `${call.base}/account/loginwithtwofactor`,
    });
    return htmlResponse(html, 200, {
      "Set-Cookie": `__RequestVerificationToken=${csrf}; Path=/; HttpOnly; SameSite=Lax`,
    });
  });

  map.set("POST idp/account-loginwithtwofactor", async (call: Call) => {
    if (call.situation !== "ketfaktor") {
      return practiceError(501, "nem-ismert", "A kétfaktoros belépés csak a megfelelő helyzetben érhető el.");
    }
    const cookies = readCookies(call.request.headers.get("Cookie"));
    const sessionId = cookies.get("gyakorlo_session");
    const session = sessionId ? state.sessions.get(sessionId) : undefined;
    const form = new URLSearchParams(await call.request.text());
    const rawReturnUrl = form.get("ReturnUrl") ?? call.query.get("ReturnUrl") ?? "";
    const clientId = form.get("ClientId") ?? clientIdFromReturnUrl(rawReturnUrl);
    const digits = form.getAll("VerificationValue").join("");
    const code = digits || (form.get("VerificationCode") ?? "");

    if (!session || code !== "123456") {
      const csrf = randomBytes(16).toString("base64url");
      const html = renderTwoFactorPage({
        returnUrl: rawReturnUrl,
        clientId,
        csrfToken: csrf,
        action: `${call.base}/account/loginwithtwofactor`,
        error: "Hibás kétfaktoros kód. A gyakorló tesztkód: 123456.",
      });
      return htmlResponse(html, 200);
    }

    session.pending2fa = false;
    const target = callbackTarget(rawReturnUrl, call.base);
    return new Response(null, { status: 302, headers: { Location: target } });
  });

  map.set("GET idp/connect-authorize-callback", (call: Call) => {
    const cookies = readCookies(call.request.headers.get("Cookie"));
    const sessionId = cookies.get("gyakorlo_session");
    const session = sessionId ? state.sessions.get(sessionId) : undefined;
    if (!session || session.pending2fa) {
      return practiceError(401, "nincs-munkamenet", "A belépési munkamenet hiányzik vagy lejárt.");
    }
    const account = session.account;

    const redirectUri = call.query.get("redirect_uri");
    if (!redirectUri || !isAllowedRedirectUri(redirectUri)) {
      return practiceError(400, "ervenytelen-visszateresi-cim", "A megadott visszatérési cím (redirect_uri) nem engedélyezett.");
    }

    const code = randomBytes(24).toString("base64url");
    const nonce = call.query.get("nonce") ?? undefined;
    state.authCodes.set(code, {
      account,
      clientId: call.query.get("client_id") ?? "",
      redirectUri,
      codeChallenge: call.query.get("code_challenge") ?? "",
      codeChallengeMethod: call.query.get("code_challenge_method") ?? "S256",
      scope: call.query.get("scope") ?? "openid email offline_access kreta-ellenorzo-webapi.public",
      ...(nonce ? { nonce } : {}),
      expiresAt: realNow().getTime() + 5 * 60 * 1000,
    });

    const parsedRedirect = new URL(redirectUri);
    const isFixedKreta = FIXED_KRETA_REDIRECTS.has(`${parsedRedirect.origin}${parsedRedirect.pathname}`);
    const baseRedirect =
      isFixedKreta && call.situation !== "kozvetlen-atiranyitas"
        ? `${call.origin}${call.base}${parsedRedirect.pathname}`
        : redirectUri;
    const location = appendQueryParams(baseRedirect, code, call.query.get("state"));

    return new Response(null, { status: 302, headers: { Location: location } });
  });

  map.set("GET idp/account-logout", () => {
    return htmlResponse(renderLogoutPage(), 200, {
      "Set-Cookie": "gyakorlo_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
    });
  });
}
