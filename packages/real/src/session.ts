import { CLIENT_ID, IDP, APP_HEADERS } from "./kreta.ts";

export type Tokens = { access_token: string; refresh_token: string; expires_in: number };
export type Session = { instituteCode: string; accessToken(): Promise<string>; revoke(): Promise<void> };

// one host label: letters, digits and inner hyphens (codes such as abcde-fghij exist), never a dot
const INSTITUTE_CODE = /^(?=.{3,40}$)[a-z0-9]+(?:-[a-z0-9]+)*$/i;

const post = (fetch: typeof globalThis.fetch, path: string, form: Record<string, string>) =>
  fetch(`${IDP}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...APP_HEADERS },
    body: new URLSearchParams(form).toString(),
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
  });

/** Asks Kréta to cancel both tokens. Failures are ignored: there is nothing more to do on the way out. */
export async function revokeTokens(fetch: typeof globalThis.fetch, tokens: Pick<Tokens, "access_token" | "refresh_token">): Promise<void> {
  for (const [token, hint] of [[tokens.refresh_token, "refresh_token"], [tokens.access_token, "access_token"]] as const)
    await post(fetch, "/connect/revocation", { client_id: CLIENT_ID, token, token_type_hint: hint }).catch(() => undefined);
}

function instituteCodeOf(accessToken: string): string {
  try {
    const claims = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString()) as Record<string, unknown>;
    const code = claims["kreta:institute_code"];
    if (typeof code === "string" && INSTITUTE_CODE.test(code)) return code.toLowerCase();
  } catch {
    // falls through to the error below
  }
  throw new Error("A Kréta tokenjében nincs érvényes intézménykód.");
}

/** Holds the real tokens in memory only. They never leave this closure except toward idp.e-kreta.hu. */
export function createSession(options: { fetch: typeof fetch; now: () => Date; tokens: Tokens }): Session {
  const { fetch, now } = options;
  let tokens = options.tokens;
  let expiresAt = now().getTime() + tokens.expires_in * 1000;
  let refreshing: Promise<void> | null = null;
  let revoked: Promise<void> | null = null;
  const instituteCode = instituteCodeOf(tokens.access_token);

  const refresh = async () => {
    const res = await post(fetch, "/connect/token", { client_id: CLIENT_ID, grant_type: "refresh_token", refresh_token: tokens.refresh_token });
    if (res.status !== 200) throw new Error("A token frissítése nem sikerült. Lépj be újra.");
    const next = (await res.json()) as Partial<Tokens>;
    if (typeof next.access_token !== "string" || typeof next.expires_in !== "number") throw new Error("A token frissítése nem sikerült. Lépj be újra.");
    tokens = { access_token: next.access_token, refresh_token: next.refresh_token ?? tokens.refresh_token, expires_in: next.expires_in };
    expiresAt = now().getTime() + tokens.expires_in * 1000;
  };

  return {
    instituteCode,
    async accessToken() {
      if (expiresAt - now().getTime() < 60_000) {
        refreshing ??= refresh().finally(() => void (refreshing = null));
        await refreshing;
      }
      return tokens.access_token;
    },
    revoke() {
      revoked ??= (async () => {
        // a refresh in flight would otherwise leave its new tokens alive
        await refreshing?.catch(() => undefined);
        await revokeTokens(fetch, tokens);
      })();
      return revoked;
    },
  };
}
