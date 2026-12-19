import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { fixedTokens } from "../src/login/tokens.ts";
import { loadPractice } from "../src/practice.ts";
import { checkSituations, loadSituations } from "../src/situations.ts";

const dataDir = join(import.meta.dir, "..", "..", "..", "data");
const ds = loadDataset(dataDir);
const practice = loadPractice(join(dataDir, "practice"));
const tokens = fixedTokens(practice);
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

function s256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function extractHidden(html: string, name: string): string {
  const re = new RegExp(`<input[^>]*name="${name}"[^>]*value="([^"]*)"`, "i");
  const raw = re.exec(html)?.[1] ?? "";
  return raw
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

function cookiesOf(res: Response): string {
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
}

describe("error situations", () => {
  test("data/practice/situations.yaml has all 10 situations, each with a source or Nem forrásból való", () => {
    const situations = loadSituations(join(dataDir, "practice", "situations.yaml"));
    expect(checkSituations(situations)).toEqual([]);
    expect(situations.map((s) => s.id).sort()).toEqual([
      "belepes-200",
      "frissites-elutasitva",
      "hosszu-hazi",
      "ketfaktor",
      "kozvetlen-atiranyitas",
      "lassu",
      "lejart-token",
      "szerverhiba",
      "tul-sok-keres",
      "ures",
    ]);
    for (const s of situations) {
      expect(Boolean(s.source.endpoint || s.source.url || s.source.note?.includes("Nem forrásból való"))).toBe(true);
    }
  });

  test("unknown situation returns 404 listing valid situation names", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const res = await server(new Request("http://127.0.0.1:4010/_helyzet/nincs-ilyen/nonce"));
    expect(res.status).toBe(404);
    const body = (await res.json()) as { gyakorlo: { uzenet: string } };
    expect(body.gyakorlo.uzenet).toContain("lejart-token");
    expect(body.gyakorlo.uzenet).toContain("lassu");
  });

  test("lejart-token returns 401 on mobile/eadmin until refreshed, then refreshed token works", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const loginRes = await server(
      new Request("http://127.0.0.1:4010/_helyzet/lejart-token/connect/token", {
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
    expect(loginRes.status).toBe(200);
    const { access_token: oldTok, refresh_token: rt } = (await loginRes.json()) as {
      access_token: string;
      refresh_token: string;
    };

    const rejected = await server(
      new Request("http://127.0.0.1:4010/_helyzet/lejart-token/ellenorzo/v3/sajat/Ertekelesek", {
        headers: auth(oldTok),
      }),
    );
    expect(rejected.status).toBe(401);

    const refreshRes = await server(
      new Request("http://127.0.0.1:4010/_helyzet/lejart-token/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: "kreta-ellenorzo-mobile",
          refresh_token: rt,
        }).toString(),
      }),
    );
    expect(refreshRes.status).toBe(200);
    const { access_token: newTok } = (await refreshRes.json()) as { access_token: string };

    const ok = await server(
      new Request("http://127.0.0.1:4010/_helyzet/lejart-token/ellenorzo/v3/sajat/Ertekelesek", {
        headers: auth(newTok),
      }),
    );
    expect(ok.status).toBe(200);
  });

  test("frissites-elutasitva refuses refresh with 400 invalid_grant", async () => {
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
    const { refresh_token: rt } = (await loginRes.json()) as { refresh_token: string };

    const refRes = await server(
      new Request("http://127.0.0.1:4010/_helyzet/frissites-elutasitva/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: "kreta-ellenorzo-mobile",
          refresh_token: rt,
        }).toString(),
      }),
    );
    expect(refRes.status).toBe(400);
    expect(await refRes.json()).toEqual({ error: "invalid_grant" });
  });

  test("ketfaktor requires 2FA code 123456 after login and rejects wrong codes", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const prefix = "/_helyzet/ketfaktor";
    const verifier = "pkce-2fa-verifier-0123456789abcdef";
    const authParams = new URLSearchParams({
      client_id: "kreta-ellenorzo-student-mobile-android",
      redirect_uri: "http://127.0.0.1:8080/cb",
      response_type: "code",
      code_challenge: s256(verifier),
      code_challenge_method: "S256",
      state: "s-2fa",
    });

    const aRes = await server(new Request(`http://127.0.0.1:4010${prefix}/connect/authorize?${authParams}`));
    expect(aRes.status).toBe(302);
    const loginGet = await server(new Request(new URL(aRes.headers.get("Location")!, "http://127.0.0.1:4010").toString()));
    const html1 = await loginGet.text();
    const c1 = cookiesOf(loginGet);

    const loginPost = await server(
      new Request(`http://127.0.0.1:4010${prefix}/Account/Login`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: c1 },
        body: new URLSearchParams({
          __RequestVerificationToken: extractHidden(html1, "__RequestVerificationToken"),
          ReturnUrl: extractHidden(html1, "ReturnUrl"),
          IsTemporaryLogin: "False",
          ClientId: "kreta-ellenorzo-student-mobile-android",
          UserName: "minta.anna",
          Password: "gyakorlo",
          InstituteCode: "gyakorloiskola",
          loginType: "InstituteLogin",
        }).toString(),
      }),
    );
    expect(loginPost.status).toBe(302);
    const twoFaLoc = loginPost.headers.get("Location")!;
    expect(twoFaLoc).toContain(`${prefix}/account/loginwithtwofactor`);
    const c2 = [c1, cookiesOf(loginPost)].filter(Boolean).join("; ");

    const twoFaGet = await server(
      new Request(new URL(twoFaLoc, "http://127.0.0.1:4010").toString(), { headers: { Cookie: c2 } }),
    );
    expect(twoFaGet.status).toBe(200);
    const twoFaHtml = await twoFaGet.text();
    expect(twoFaHtml).toContain("VerificationValue");

    // Wrong code
    const badCode = await server(
      new Request(`http://127.0.0.1:4010${prefix}/account/loginwithtwofactor`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: c2 },
        body: new URLSearchParams({
          __RequestVerificationToken: extractHidden(twoFaHtml, "__RequestVerificationToken"),
          ReturnUrl: extractHidden(twoFaHtml, "ReturnUrl"),
          ClientId: extractHidden(twoFaHtml, "ClientId"),
          VerificationCode: "000000",
        }).toString(),
      }),
    );
    expect(badCode.status).toBe(200);
    expect(await badCode.text()).toContain("validation-summary-errors");

    // Correct code 123456
    const goodCode = await server(
      new Request(`http://127.0.0.1:4010${prefix}/account/loginwithtwofactor`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: c2 },
        body: new URLSearchParams({
          __RequestVerificationToken: extractHidden(twoFaHtml, "__RequestVerificationToken"),
          ReturnUrl: extractHidden(twoFaHtml, "ReturnUrl"),
          ClientId: extractHidden(twoFaHtml, "ClientId"),
          VerificationCode: "123456",
        }).toString(),
      }),
    );
    expect(goodCode.status).toBe(302);
    const cbLoc = goodCode.headers.get("Location")!;
    expect(cbLoc).toContain(`${prefix}/connect/authorize/callback`);
    const cbRes = await server(
      new Request(new URL(cbLoc, "http://127.0.0.1:4010").toString(), { headers: { Cookie: c2 } }),
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("Location")).toStartWith("http://127.0.0.1:8080/cb?code=");
  });

  test("szerverhiba, tul-sok-keres, and lassu behave as documented", async () => {
    const waited: number[] = [];
    const server = createPracticeServer({
      dataset: ds,
      practice,
      mode: "local",
      sleep: async (ms) => {
        waited.push(ms);
      },
    });
    const h = auth(tokens["minta.anna"]!);

    const err500 = await server(
      new Request("http://127.0.0.1:4010/_helyzet/szerverhiba/ellenorzo/v3/sajat/Ertekelesek", { headers: h }),
    );
    expect(err500.status).toBe(500);

    const err429 = await server(
      new Request("http://127.0.0.1:4010/_helyzet/tul-sok-keres/api/v1/kommunikacio/postaladaelemek/beerkezett", {
        headers: h,
      }),
    );
    expect(err429.status).toBe(429);

    const slow = await server(
      new Request("http://127.0.0.1:4010/_helyzet/lassu/ellenorzo/v3/sajat/Ertekelesek", { headers: h }),
    );
    expect(slow.status).toBe(200);
    expect(waited).toEqual([5000]);
  });

  test("ures returns empty lists, hosszu-hazi rejects >21 day range, and prefixes combine in any order", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const h = auth(tokens["minta.anna"]!);

    for (const prefix of [
      "/_terem/r1/_ido/2027-03-01/_helyzet/ures",
      "/_helyzet/ures/_terem/r1/_ido/2027-03-01",
    ]) {
      const grades = await server(
        new Request(`http://127.0.0.1:4010${prefix}/ellenorzo/v3/sajat/Ertekelesek`, { headers: h }),
      );
      expect(grades.status).toBe(200);
      expect(await grades.json()).toEqual([]);

      const inbox = await server(
        new Request(`http://127.0.0.1:4010${prefix}/api/v1/kommunikacio/postaladaelemek/beerkezett`, { headers: h }),
      );
      expect(inbox.status).toBe(200);
      expect(await inbox.json()).toEqual([]);

      const disco = (await (
        await server(new Request(`http://127.0.0.1:4010${prefix}/.well-known/openid-configuration`))
      ).json()) as { issuer: string; authorization_endpoint: string };
      expect(disco.issuer).toBe(`http://127.0.0.1:4010${prefix}`);
      expect(disco.authorization_endpoint).toBe(`http://127.0.0.1:4010${prefix}/connect/authorize`);
    }

    const hwTooLong = await server(
      new Request(
        "http://127.0.0.1:4010/_helyzet/hosszu-hazi/ellenorzo/v3/sajat/HaziFeladatok?datumTol=2026-10-01&datumIg=2026-10-25",
        { headers: h },
      ),
    );
    expect(hwTooLong.status).toBe(400);

    const hwOneDate = await server(
      new Request(
        "http://127.0.0.1:4010/_helyzet/hosszu-hazi/ellenorzo/v3/sajat/HaziFeladatok?datumTol=2026-10-01",
        { headers: h },
      ),
    );
    expect(hwOneDate.status).toBe(200);
  });

  test("kozvetlen-atiranyitas redirects directly to Kréta URI, and belepes-200 returns 200 link", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    // belepes-200
    const auth200 = await server(
      new Request(
        "http://127.0.0.1:4010/_helyzet/belepes-200/connect/authorize?client_id=c&redirect_uri=http://127.0.0.1:8080/cb&response_type=code&state=s1",
      ),
    );
    const loginGet200 = await server(
      new Request(new URL(auth200.headers.get("Location")!, "http://127.0.0.1:4010").toString()),
    );
    const html200 = await loginGet200.text();
    const post200 = await server(
      new Request("http://127.0.0.1:4010/_helyzet/belepes-200/Account/Login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookiesOf(loginGet200) },
        body: new URLSearchParams({
          __RequestVerificationToken: extractHidden(html200, "__RequestVerificationToken"),
          ReturnUrl: extractHidden(html200, "ReturnUrl"),
          UserName: "minta.anna",
          Password: "gyakorlo",
          InstituteCode: "gyakorloiskola",
        }).toString(),
      }),
    );
    expect(post200.status).toBe(200);
    const body200 = await post200.text();
    expect(body200).toContain("/_helyzet/belepes-200/connect/authorize/callback");

    // kozvetlen-atiranyitas
    const fixedRedirect = "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect";
    const authDirect = await server(
      new Request(
        `http://127.0.0.1:4010/_helyzet/kozvetlen-atiranyitas/connect/authorize?client_id=c&redirect_uri=${encodeURIComponent(fixedRedirect)}&response_type=code&state=s2`,
      ),
    );
    const loginGetDirect = await server(
      new Request(new URL(authDirect.headers.get("Location")!, "http://127.0.0.1:4010").toString()),
    );
    const htmlDirect = await loginGetDirect.text();
    const cDirect1 = cookiesOf(loginGetDirect);
    const postDirect = await server(
      new Request("http://127.0.0.1:4010/_helyzet/kozvetlen-atiranyitas/Account/Login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cDirect1 },
        body: new URLSearchParams({
          __RequestVerificationToken: extractHidden(htmlDirect, "__RequestVerificationToken"),
          ReturnUrl: extractHidden(htmlDirect, "ReturnUrl"),
          UserName: "minta.anna",
          Password: "gyakorlo",
          InstituteCode: "gyakorloiskola",
        }).toString(),
      }),
    );
    const cbDirect = await server(
      new Request(new URL(postDirect.headers.get("Location")!, "http://127.0.0.1:4010").toString(), {
        headers: { Cookie: [cDirect1, cookiesOf(postDirect)].filter(Boolean).join("; ") },
      }),
    );
    expect(cbDirect.status).toBe(302);
    expect(cbDirect.headers.get("Location")).toStartWith(`${fixedRedirect}?code=`);
  });
});
