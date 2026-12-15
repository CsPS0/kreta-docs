/** A made-up Kréta for the tests: it answers in memory and never opens a connection. */
export type FakeRequest = { method: string; url: string; headerNames: string[]; authorization: string | null; body: string };
type Answer = { status: number; body: unknown; headers?: Record<string, string> };

const isKretaHost = (host: string) => /(^|\.)(e-kreta|ekreta)\.hu$/.test(host);

export function createFakeKreta() {
  const requests: FakeRequest[] = [];
  const answers = new Map<string, Answer>();
  const failures: number[] = [];
  let fallback: Answer | undefined;
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!isKretaHost(url.hostname)) throw new Error(`fake Kréta: not a Kréta host: ${url.hostname}`);
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === "string" ? init.body : init?.body ? String(init.body) : "";
    requests.push({ method: init?.method ?? "GET", url: url.href, headerNames: [...headers.keys()].sort(), authorization: headers.get("authorization"), body });
    const failure = failures.shift();
    if (failure !== undefined) return new Response(null, { status: failure });
    const answer = answers.get(url.pathname.toLowerCase()) ?? (url.hostname === "idp.e-kreta.hu" ? undefined : fallback);
    if (!answer) return new Response(null, { status: 404 });
    const text = typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body);
    return new Response(text, { status: answer.status, headers: { "Content-Type": "application/json", ...answer.headers } });
  };
  return {
    fetch: fetch as typeof globalThis.fetch,
    requests,
    setAnswer(path: string, status: number, body: unknown, headers?: Record<string, string>) {
      answers.set(path.toLowerCase(), { status, body, headers });
    },
    /** The answer for every non-idp path without its own answer. */
    setDefault(status: number, body: unknown) {
      fallback = { status, body };
    },
    failNext(status: number) {
      failures.push(status);
    },
  };
}

/** Makes every real fetch in a test file fail unless it goes to this computer. Returns the undo. */
export function blockNetwork(): () => void {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== "127.0.0.1") throw new Error(`network blocked in tests: ${url.hostname}`);
    return real(input, init);
  }) as typeof globalThis.fetch;
  return () => void (globalThis.fetch = real);
}

/** A made-up access token: an unsigned JWT with the school code, as Kréta's tokens carry it. */
export function fakeAccessToken(instituteCode: string, tag: string): string {
  const part = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${part({ alg: "RS256", typ: "JWT" })}.${part({ "kreta:institute_code": instituteCode, tag })}.c2lnbmF0dXJl`;
}

export const fakeTokenAnswer = (instituteCode: string, tag: string, expiresIn = 1800) => ({
  access_token: fakeAccessToken(instituteCode, tag),
  refresh_token: `refresh-${tag}`,
  expires_in: expiresIn,
  token_type: "Bearer",
});
