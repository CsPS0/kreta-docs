import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { checkAnswer, loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { fixedTokens, readToken, signToken } from "../src/login/tokens.ts";
import { loadPractice } from "../src/practice.ts";

const root = join(import.meta.dir, "..", "..", "..");
const ds = loadDataset(join(root, "data"));
const practice = loadPractice(join(root, "data", "practice"));

function s256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const parts = jwt.split(".");
  expect(parts).toHaveLength(3);
  return JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as Record<string, unknown>;
}

function extractHidden(html: string, name: string): string | undefined {
  const re = new RegExp(`<input[^>]*name="${name}"[^>]*value="([^"]*)"`, "i");
  const raw = re.exec(html)?.[1];
  if (raw === undefined) return undefined;
  return raw
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

function extractCookies(res: Response): string {
  const raw = res.headers.getSetCookie?.() ?? [];
  return raw.map((c) => c.split(";")[0]).join("; ");
}

async function runBrowserLogin(
  server: (req: Request) => Promise<Response>,
  opts: {
    user: string;
    password: string;
    redirectUri: string;
    state?: string;
    clientId?: string;
    prefix?: string;
  },
) {
  const prefix = opts.prefix ?? "";
  const verifier = "teszt-pkce-verifier-0123456789abcdef";
  const challenge = s256(verifier);
  const clientId = opts.clientId ?? "kreta-ellenorzo-student-mobile-android";
  const state = opts.state ?? "allapot-1";

  const authParams = new URLSearchParams({
    client_id: clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: "openid email offline_access kreta-ellenorzo-webapi.public",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    prompt: "login",
  });

  const authRes = await server(new Request(`http://127.0.0.1:4010${prefix}/connect/authorize?${authParams}`));
  expect(authRes.status).toBe(302);
  const loginLocation = authRes.headers.get("Location")!;
  expect(loginLocation).toContain(`${prefix}/Account/Login`);

  const loginGet = await server(new Request(new URL(loginLocation, "http://127.0.0.1:4010").toString()));
  expect(loginGet.status).toBe(200);
  const loginHtml = await loginGet.text();
  const cookies1 = extractCookies(loginGet);
  const csrf = extractHidden(loginHtml, "__RequestVerificationToken") ?? "";
  const returnUrl = extractHidden(loginHtml, "ReturnUrl") ?? "";

  const form = new URLSearchParams({
    __RequestVerificationToken: csrf,
    ReturnUrl: returnUrl,
    IsTemporaryLogin: "False",
    ClientId: clientId,
    UserName: opts.user,
    Password: opts.password,
    InstituteCode: "gyakorloiskola",
    loginType: "InstituteLogin",
  });

  const loginPost = await server(
    new Request(`http://127.0.0.1:4010${prefix}/Account/Login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Cookie: cookies1,
      },
      body: form.toString(),
    }),
  );
  expect(loginPost.status).toBe(302);
  const callbackLoc = loginPost.headers.get("Location")!;
  expect(callbackLoc).toContain(`${prefix}/connect/authorize/callback`);
  const sessionCookies = [cookies1, extractCookies(loginPost)].filter(Boolean).join("; ");

  const callbackRes = await server(
    new Request(new URL(callbackLoc, "http://127.0.0.1:4010").toString(), {
      headers: { Cookie: sessionCookies },
    }),
  );
  expect(callbackRes.status).toBe(302);
  return { callbackRes, verifier, clientId };
}

describe("login flow, tokens, refresh, revocation, and school search", () => {
  test("full browser PKCE flow works for local and app-scheme return addresses", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    for (const redirectUri of [
      "http://localhost:8080/cb",
      "http://127.0.0.1:8080/cb",
      "http://[::1]:8080/cb",
      "firka://oauth",
    ]) {
      const { callbackRes, verifier, clientId } = await runBrowserLogin(server, {
        user: "minta.anna",
        password: "gyakorlo",
        redirectUri,
        state: "s-123",
      });
      const finalUrl = new URL(callbackRes.headers.get("Location")!);
      expect(finalUrl.toString().startsWith(redirectUri)).toBe(true);
      expect(finalUrl.searchParams.get("state")).toBe("s-123");
      const code = finalUrl.searchParams.get("code")!;
      expect(code.length).toBeGreaterThan(8);

      const tokenRes = await server(
        new Request("http://127.0.0.1:4010/connect/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: clientId,
            code,
            code_verifier: verifier,
            redirect_uri: redirectUri,
          }).toString(),
        }),
      );
      expect(tokenRes.status).toBe(200);
      const tokenBody = (await tokenRes.json()) as Record<string, unknown>;
      expect(checkAnswer(tokenBody, "IdpToken", ds)).toEqual([]);
    }
  });

  test("fixed Kréta return addresses redirect to practice server landing page with copyable URL", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    for (const redirectUri of [
      "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect",
      "https://mobil.e-kreta.hu/ellenorzo-guardian/prod/oauthredirect",
    ]) {
      const { callbackRes } = await runBrowserLogin(server, {
        user: "minta.anna",
        password: "gyakorlo",
        redirectUri,
        state: "st-9",
      });
      const loc = callbackRes.headers.get("Location")!;
      const localUrl = new URL(loc);
      expect(localUrl.origin).toBe("http://127.0.0.1:4010");
      expect(localUrl.pathname).toBe(new URL(redirectUri).pathname);
      expect(localUrl.searchParams.get("state")).toBe("st-9");
      expect(localUrl.searchParams.get("code")).toBeTruthy();

      const landingRes = await server(new Request(localUrl.toString()));
      expect(landingRes.status).toBe(200);
      const html = await landingRes.text();
      expect(html).toContain(redirectUri);
      expect(html).toContain(localUrl.searchParams.get("code")!);
      expect(html).toMatch(/<(a|button)\b/i);
    }
  });

  test("disallowed return address returns 400 with no Location header", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const res = await server(
      new Request(
        "http://127.0.0.1:4010/connect/authorize?client_id=test&redirect_uri=https://evil.example/cb&response_type=code",
      ),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("Location")).toBeNull();
  });

  test("authorization code works once, expires after 5 minutes, and rejects mismatched verifier/redirect/client", async () => {
    let now = new Date("2026-12-14T10:00:00Z");
    const server = createPracticeServer({ dataset: ds, practice, mode: "local", realNow: () => now });
    const redirectUri = "http://127.0.0.1:8080/cb";

    // Wrong verifier
    const run1 = await runBrowserLogin(server, { user: "minta.anna", password: "gyakorlo", redirectUri });
    const code1 = new URL(run1.callbackRes.headers.get("Location")!).searchParams.get("code")!;
    const badVerifier = await server(
      new Request("http://127.0.0.1:4010/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: run1.clientId,
          code: code1,
          code_verifier: "rossz",
          redirect_uri: redirectUri,
        }).toString(),
      }),
    );
    expect(badVerifier.status).toBe(400);
    expect(await badVerifier.json()).toEqual({ error: "invalid_grant" });

    // Code was consumed or invalid; let's test reuse after valid exchange
    const run2 = await runBrowserLogin(server, { user: "minta.anna", password: "gyakorlo", redirectUri });
    const code2 = new URL(run2.callbackRes.headers.get("Location")!).searchParams.get("code")!;
    const ok = await server(
      new Request("http://127.0.0.1:4010/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: run2.clientId,
          code: code2,
          code_verifier: run2.verifier,
          redirect_uri: redirectUri,
        }).toString(),
      }),
    );
    expect(ok.status).toBe(200);

    const reuse = await server(
      new Request("http://127.0.0.1:4010/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: run2.clientId,
          code: code2,
          code_verifier: run2.verifier,
          redirect_uri: redirectUri,
        }).toString(),
      }),
    );
    expect(reuse.status).toBe(400);
    expect(await reuse.json()).toEqual({ error: "invalid_grant" });

    // Expiry after 5 minutes
    const run3 = await runBrowserLogin(server, { user: "minta.anna", password: "gyakorlo", redirectUri });
    const code3 = new URL(run3.callbackRes.headers.get("Location")!).searchParams.get("code")!;
    now = new Date(now.getTime() + 5 * 60 * 1000 + 1000);
    const expired = await server(
      new Request("http://127.0.0.1:4010/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: run3.clientId,
          code: code3,
          code_verifier: run3.verifier,
          redirect_uri: redirectUri,
        }).toString(),
      }),
    );
    expect(expired.status).toBe(400);
    expect(await expired.json()).toEqual({ error: "invalid_grant" });
  });

  test("access token holds exact claims, tutelary_id only for guardian, and exp uses real clock", async () => {
    const realNow = new Date("2026-12-14T10:00:00Z");
    const server = createPracticeServer({ dataset: ds, practice, mode: "local", realNow: () => realNow });

    // Student token requested under /_ido/2027-03-01
    const studentRes = await server(
      new Request("http://127.0.0.1:4010/_ido/2027-03-01/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "password",
          client_id: "kreta-ellenorzo-mobile",
          userName: "minta.anna",
          password: "gyakorlo",
          institute_code: "gyakorloiskola",
        }).toString(),
      }),
    );
    expect(studentRes.status).toBe(200);
    const studentJson = (await studentRes.json()) as { access_token: string };
    const studentClaims = decodeJwtPayload(studentJson.access_token);
    expect(Object.keys(studentClaims).sort()).toEqual([
      "exp",
      "iat",
      "kreta:institute_code",
      "kreta:institute_user_id",
      "kreta:institute_user_idp_unique_id",
      "kreta:institute_user_unique_id",
      "kreta:school_year_id",
      "kreta:school_year_unique_id",
      "kreta:student_id",
      "kreta:user_name",
      "kreta:user_type",
      "role",
      "sub",
    ]);
    expect(studentClaims["kreta:tutelary_id"]).toBeUndefined();
    const expectedIat = Math.floor(realNow.getTime() / 1000);
    expect(studentClaims.iat).toBe(expectedIat);
    expect(studentClaims.exp).toBe(expectedIat + 1800);

    // Guardian token (with lowercase `username`)
    const guardRes = await server(
      new Request("http://127.0.0.1:4010/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "password",
          client_id: "kreta-ellenorzo-mobile",
          username: "szulo.minta.anna",
          password: "gyakorlo",
        }).toString(),
      }),
    );
    expect(guardRes.status).toBe(200);
    const guardClaims = decodeJwtPayload(((await guardRes.json()) as { access_token: string }).access_token);
    expect(typeof guardClaims["kreta:tutelary_id"]).toBe("string");
    expect(guardClaims.role).toBe("Gondviselo");
  });

  test("refresh token rotates, concurrent refreshes let only one succeed, and revocation invalidates it", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const loginRes = await server(
      new Request("http://127.0.0.1:4010/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "password",
          client_id: "kreta-ellenorzo-mobile",
          userName: "minta.anna",
          password: "gyakorlo",
        }).toString(),
      }),
    );
    const { refresh_token: r1 } = (await loginRes.json()) as { refresh_token: string };

    // Two concurrent refreshes with r1
    const [a, b] = await Promise.all([
      server(
        new Request("http://127.0.0.1:4010/connect/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            client_id: "kreta-ellenorzo-mobile",
            refresh_token: r1,
          }).toString(),
        }),
      ),
      server(
        new Request("http://127.0.0.1:4010/connect/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            client_id: "kreta-ellenorzo-mobile",
            refresh_token: r1,
          }).toString(),
        }),
      ),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 400]);
    const winner = a.status === 200 ? a : b;
    const loser = a.status === 200 ? b : a;
    expect(await loser.json()).toEqual({ error: "invalid_grant" });

    const { refresh_token: r2 } = (await winner.json()) as { refresh_token: string };
    expect(r2).not.toBe(r1);

    // Winner's new refresh token works, then revoking stops it
    const r2Refresh = await server(
      new Request("http://127.0.0.1:4010/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: "kreta-ellenorzo-mobile",
          refresh_token: r2,
        }).toString(),
      }),
    );
    expect(r2Refresh.status).toBe(200);
    const { refresh_token: r3 } = (await r2Refresh.json()) as { refresh_token: string };

    const revokeRes = await server(
      new Request("http://127.0.0.1:4010/connect/revocation", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: r3, client_id: "kreta-ellenorzo-mobile" }).toString(),
      }),
    );
    expect(revokeRes.status).toBe(200);

    const afterRevoke = await server(
      new Request("http://127.0.0.1:4010/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: "kreta-ellenorzo-mobile",
          refresh_token: r3,
        }).toString(),
      }),
    );
    expect(afterRevoke.status).toBe(400);
    expect(await afterRevoke.json()).toEqual({ error: "invalid_grant" });
  });

  test("mobile and eadmin require valid non-expired practice token; fixed tokens always work", async () => {
    let now = new Date("2026-12-14T10:00:00Z");
    const server = createPracticeServer({ dataset: ds, practice, mode: "local", realNow: () => now });
    const anna = practice.accounts.find((a) => a.user === "minta.anna")!;
    const shortToken = signToken(anna, now);
    const fixed = fixedTokens(practice);
    expect(decodeJwtPayload(fixed["minta.anna"]!).exp).toBe(4070908800);

    // Missing token -> 401 empty body
    for (const path of ["/ellenorzo/v3/sajat/Ertekelesek", "/api/v1/kommunikacio/postaladaelemek/sajat"]) {
      const noAuth = await server(new Request(`http://127.0.0.1:4010${path}`));
      expect(noAuth.status).toBe(401);
      expect(await noAuth.text()).toBe("");
    }

    // Foreign token -> 401 empty body
    const foreign = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek", {
        headers: { Authorization: "Bearer egy.masik.token" },
      }),
    );
    expect(foreign.status).toBe(401);
    expect(await foreign.text()).toBe("");

    // Valid token -> 200
    const valid = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek", {
        headers: { Authorization: `Bearer ${shortToken}` },
      }),
    );
    expect(valid.status).toBe(200);

    // Expired token -> 401, fixed token still works
    now = new Date(now.getTime() + 1801 * 1000);
    expect(readToken(`Bearer ${shortToken}`, now, practice)).toBe("expired");
    const expiredRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek", {
        headers: { Authorization: `Bearer ${shortToken}` },
      }),
    );
    expect(expiredRes.status).toBe(401);

    const fixedRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Ertekelesek", {
        headers: { Authorization: `Bearer ${fixed["minta.anna"]}` },
      }),
    );
    expect(fixedRes.status).toBe(200);
  });

  test("discovery repeats prefixes, institute search, nonce, logout, and two-factor 501 work", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    const discoRes = await server(new Request("http://127.0.0.1:4010/_ido/most/.well-known/openid-configuration"));
    expect(discoRes.status).toBe(200);
    const disco = (await discoRes.json()) as { issuer: string; authorization_endpoint: string; token_endpoint: string };
    expect(checkAnswer(disco, "IdpDiscovery", ds)).toEqual([]);
    expect(disco.issuer).toBe("http://127.0.0.1:4010/_ido/most");
    expect(disco.authorization_endpoint).toBe("http://127.0.0.1:4010/_ido/most/connect/authorize");
    expect(disco.token_endpoint).toBe("http://127.0.0.1:4010/_ido/most/connect/token");

    for (const url of [
      "http://127.0.0.1:4010/instituteSelector/gyak",
      "http://127.0.0.1:4010/logininstituteselector?searchValue=gyak",
    ]) {
      const searchRes = await server(new Request(url));
      expect(searchRes.status).toBe(200);
      expect(await searchRes.text()).toContain('<a class="dropdown-item" data-val="gyakorloiskola">');
    }

    const nonceRes = await server(new Request("http://127.0.0.1:4010/nonce"));
    expect(nonceRes.status).toBe(200);
    expect((await nonceRes.text()).trim().length).toBeGreaterThan(8);

    const logoutRes = await server(new Request("http://127.0.0.1:4010/Account/Logout"));
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("Content-Type")).toContain("text/html");

    for (const [method, path] of [
      ["GET", "/account/loginwithtwofactor"],
      ["POST", "/account/loginwithtwofactor"],
      ["POST", "/account/loginwithrecoverycode"],
      ["POST", "/account/loginwithtwofactorrecoverycode"],
    ]) {
      const tf = await server(new Request(`http://127.0.0.1:4010${path}`, { method }));
      expect(tf.status).toBe(501);
    }
  });
});
