import { createHash, randomBytes } from "node:crypto";
import { CLIENT_ID, IDP, REDIRECT_URI, SCOPE, APP_HEADERS } from "./kreta.ts";
import type { Tokens } from "./session.ts";

const WRONG = "Ez nem a Kréta visszatérési címe ehhez a belépéshez.";
const TOO_EARLY =
  "Ez még a Kréta belépőoldalának címe, nem a visszatérési cím. A belépés után várd meg, amíg a böngésző címsorában " +
  "a mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect cím jelenik meg (az oldal maga lehet üres vagy hibás), és azt másold be. " +
  "Ha a „Tovább az alkalmazásba” gomb után a lap bezárul, a címet a böngésző előzményeiben (Ctrl+H) találod.";
const random = () => randomBytes(32).toString("base64url");

/** The login on Kréta's own page: the user finishes captcha and two-factor there, then pastes the final address. */
export function startLogin(): { url: string; finish(pasted: string, fetch: typeof globalThis.fetch): Promise<Tokens> } {
  const verifier = random();
  const state = random();
  const params = new URLSearchParams({
    prompt: "login",
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    nonce: random(),
    state,
  });
  return {
    url: `${IDP}/connect/authorize?${params}`,
    async finish(pasted, fetch) {
      let url: URL;
      try {
        url = new URL(pasted.trim());
      } catch {
        throw new Error(WRONG);
      }
      if (url.origin === IDP && url.pathname.startsWith("/connect/authorize")) throw new Error(TOO_EARLY);
      const codes = url.searchParams.getAll("code");
      if (url.origin + url.pathname !== REDIRECT_URI || url.searchParams.get("state") !== state || codes.length !== 1 || !codes[0])
        throw new Error(WRONG);
      const res = await fetch(`${IDP}/connect/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", ...APP_HEADERS },
        body: new URLSearchParams({ grant_type: "authorization_code", code: codes[0], code_verifier: verifier, redirect_uri: REDIRECT_URI, client_id: CLIENT_ID }).toString(),
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
      });
      const tokens = res.status === 200 ? ((await res.json()) as Partial<Tokens>) : {};
      if (typeof tokens.access_token !== "string" || typeof tokens.refresh_token !== "string" || typeof tokens.expires_in !== "number")
        throw new Error(`A belépés nem sikerült: a Kréta ${res.status} kódot adott. Próbáld újra.`);
      return tokens as Tokens;
    },
  };
}
