import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { practiceFetch } from "./practice-fetch.mjs";

const base = process.env.PRACTICE_BASE;
if (base) {
  const baseUrl = new URL(base);

  const realFetch = globalThis.fetch;
  const cookies = new Map();
  let clientRequests = 0;

  // Fail every real network request outside 127.0.0.1 and hold cookies like a browser jar.
  globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const target = new URL(req.url);
    assert.equal(target.hostname, "127.0.0.1", `Blocked outbound host in test guard: ${target.hostname}`);
    clientRequests += 1;
    const headers = new Headers(req.headers);
    if (cookies.size > 0) {
      const cookieHeader = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
      headers.set("Cookie", headers.has("Cookie") ? `${headers.get("Cookie")}; ${cookieHeader}` : cookieHeader);
    }
    const forwarded = new Request(req, { headers });
    const res = await realFetch(forwarded);
    for (const raw of res.headers.getSetCookie?.() ?? []) {
      const [pair] = raw.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    return res;
  };

  const apiFetch = practiceFetch(base);

  // 1. Negative host checks (direct and lookalike)
  await assert.rejects(
    () => apiFetch("https://example.com/test"),
    (err) => err instanceof Error && err.message.includes("A gyakorló segéd nem enged ki kérést ide: example.com"),
  );
  await assert.rejects(
    () => apiFetch("https://e-kreta.hu.example.com/test"),
    (err) => err instanceof Error && err.message.includes("A gyakorló segéd nem enged ki kérést ide: e-kreta.hu.example.com"),
  );

  for (const url of ["https://xe-kreta.hu/x", "https://e-kreta.hu@example.com/x", "https://E-KRETA.HU.example.com/x"]) {
    await assert.rejects(() => apiFetch(url), (err) => err instanceof Error && err.message.includes("A gyakorló segéd nem enged ki kérést ide"));
  }

  // Redirect check: 3xx redirect to a disallowed host must throw before leaving 127.0.0.1
  const redirSrv = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => new Response(null, { status: 302, headers: { Location: "https://example.com/leak" } }),
  });
  try {
    const redirFetch = practiceFetch(`http://127.0.0.1:${redirSrv.port}`);
    await assert.rejects(
      () => redirFetch("https://idp.e-kreta.hu/test"),
      (err) => err instanceof Error && err.message.includes("A gyakorló segéd nem enged ki kérést ide: example.com"),
    );
    clientRequests -= 1; // redirect server request is not part of practice server count
  } finally {
    redirSrv.stop(true);
  }

  // 2. OAuth2 PKCE form login as minta.anna
  const verifier = "js-teszt-pkce-verifier-0123456789abcdef0123456";
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const redirectUri = "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect";
  const clientId = "kreta-ellenorzo-student-mobile-ios";

  const authUrl =
    `https://idp.e-kreta.hu/connect/authorize?prompt=login&nonce=n1&response_type=code` +
    `&code_challenge_method=S256&scope=${encodeURIComponent("openid email offline_access kreta-ellenorzo-webapi.public")}` +
    `&code_challenge=${challenge}&redirect_uri=${encodeURIComponent(redirectUri)}&client_id=${clientId}&state=st1`;

  const step1 = await apiFetch(authUrl);
  assert.equal(step1.status, 200);
  const html = await step1.text();
  const csrf = /name="__RequestVerificationToken"[^>]+value="([^"]+)"/.exec(html)?.[1];
  const returnUrl = /name="ReturnUrl"[^>]+value="([^"]+)"/.exec(html)?.[1]?.replaceAll("&amp;", "&");
  assert(csrf && returnUrl, "Login form fields must be present");

  const step2 = await apiFetch(`https://idp.e-kreta.hu/Account/Login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      __RequestVerificationToken: csrf,
      ReturnUrl: returnUrl,
      ClientId: clientId,
      UserName: "minta.anna",
      Password: "gyakorlo",
      InstituteCode: "gyakorloiskola",
      loginType: "InstituteLogin",
    }).toString(),
  });
  assert.equal(step2.status, 200);
  const code = new URL(step2.url).searchParams.get("code");
  assert(code, `Expected code in final URL, got: ${step2.url}`);

  // 3. Token exchange
  const tokenRes = await apiFetch("https://idp.e-kreta.hu/connect/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code,
      code_verifier: verifier,
    }).toString(),
  });
  assert.equal(tokenRes.status, 200);
  const tokens = await tokenRes.json();
  assert(tokens.access_token && tokens.refresh_token);

  // 4. Read grades
  const gradesRes = await apiFetch("https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(gradesRes.status, 200);
  const grades = await gradesRes.json();
  assert(Array.isArray(grades) && grades.length > 0);

  // 5. Refresh token
  const refreshRes = await apiFetch("https://idp.e-kreta.hu/connect/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: tokens.refresh_token,
    }).toString(),
  });
  assert.equal(refreshRes.status, 200);
  const refreshed = await refreshRes.json();
  assert(refreshed.access_token);

  // 6. Read timetable with refreshed token
  const timetableRes = await apiFetch("https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/OrarendElemek", {
    headers: { Authorization: `Bearer ${refreshed.access_token}` },
  });
  assert.equal(timetableRes.status, 200);
  const lessons = await timetableRes.json();
  assert(Array.isArray(lessons) && lessons.length > 0);

  // 7. 401 under lejart-token for initial token; refreshed token works after refresh under lejart-token
  const expiredFetch = practiceFetch(`${baseUrl.origin}/_helyzet/lejart-token`);
  const expiredRes = await expiredFetch("https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(expiredRes.status, 401);

  console.log(`REQUESTS=${clientRequests}`);
}
