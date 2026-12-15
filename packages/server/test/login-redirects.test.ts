import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { isAllowedRedirectUri } from "../src/login/authorize.ts";
import { fixedTokens } from "../src/login/tokens.ts";
import { loadPractice } from "../src/practice.ts";

// A login must never end on a real Kréta address or on another site, whatever the client sends.

const root = join(import.meta.dir, "..", "..", "..");
const ds = loadDataset(join(root, "data"));
const practice = loadPractice(join(root, "data", "practice"));
const BASE = "http://127.0.0.1:4010";

const login = (returnUrl: string, situation = "") => {
  const lines: string[] = [];
  const server = createPracticeServer({ dataset: ds, practice, mode: "local", log: (l) => lines.push(l) });
  const body = new URLSearchParams({ UserName: "minta.anna", Password: "gyakorlo", InstituteCode: "gyakorloiskola", ReturnUrl: returnUrl });
  return {
    lines,
    response: server(new Request(`${BASE}${situation}/Account/Login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    })),
  };
};

describe("return addresses of the login", () => {
  test.each([
    "intent://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect#Intent;scheme=https;end",
    "ftp://127.0.0.1/cb",
    "ws://127.0.0.1/cb",
    "wss://127.0.0.1/cb",
    "blob:http://127.0.0.1/x",
    "about:blank",
    "mailto:a@example.com",
    "myapp://mobil.e-kreta.hu/cb",
    "firka://idp.ekreta.hu/cb",
    "firka://iskola.e-kreta.hu./cb",
    "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect/../x",
    "https://evil.example/ellenorzo-student/prod/oauthredirect",
  ])("%s is refused", (uri) => {
    expect(isAllowedRedirectUri(uri)).toBe(false);
  });

  test.each([
    "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect",
    "https://mobil.e-kreta.hu/ellenorzo-guardian/prod/oauthredirect",
    "http://localhost:3000/cb",
    "http://127.0.0.1/cb",
    "http://[::1]:8080/cb",
    "firka://callback",
    "hu.example.app:/oauth",
  ])("%s is allowed", (uri) => {
    expect(isAllowedRedirectUri(uri)).toBe(true);
  });

  test("/connect/authorize refuses an intent: address and sends no code", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const q = new URLSearchParams({
      client_id: "c", response_type: "code",
      redirect_uri: "intent://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect#Intent;scheme=https;end",
    });
    const res = await server(new Request(`${BASE}/connect/authorize?${q}`));
    expect(res.status).toBe(400);
    expect(res.headers.get("Location")).toBeNull();
  });
});

describe("the address after a good login", () => {
  test.each([
    "/%09/evil.example",
    "/\t/evil.example",
    "/\\evil.example",
    "//evil.example",
    "https://evil.example/connect/authorize/callback",
    "/somewhere/else",
  ])("%s does not become the redirect", async (returnUrl) => {
    const { response } = login(returnUrl);
    const res = await response;
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
  });

  test("a tab hidden in ReturnUrl is not in the belepes-200 link either", async () => {
    const { response } = login("/\t/evil.example", "/_helyzet/belepes-200");
    const html = await (await response).text();
    expect(html).not.toContain("evil.example");
  });

  test("the callback address is kept, with the prefixes", async () => {
    const { response } = login("/connect/authorize/callback?client_id=c&state=s", "/_terem/a");
    const res = await response;
    expect(res.headers.get("Location")).toBe("/_terem/a/connect/authorize/callback?client_id=c&state=s");
  });

  test("CR and LF in ReturnUrl give an answer, and nothing of the request in it or in the log", async () => {
    const lines: string[] = [];
    const server = createPracticeServer({ dataset: ds, practice, mode: "local", log: (l) => lines.push(l) });
    const res = await server(new Request(
      `${BASE}/Account/Login?Password=titok123&ReturnUrl=${encodeURIComponent("/connect/authorize/callback\r\nSet-Cookie: x=1")}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ UserName: "minta.anna", Password: "gyakorlo", InstituteCode: "gyakorloiskola" }),
      },
    ));
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/");
    expect(res.headers.get("Set-Cookie")).not.toContain("x=1");
    expect(lines.join("\n")).not.toContain("titok123");
  });

  test("an error inside an answer becomes a 500 of the server's own form, without the query", async () => {
    const lines: string[] = [];
    const answerers = new Map([["GET mobile/sajat-ertekelesek", () => { throw new Error("titok123"); }]]);
    const server = createPracticeServer({ dataset: ds, practice, mode: "local", log: (l) => lines.push(l), answerers });
    const res = await server(new Request(`${BASE}/ellenorzo/v3/sajat/Ertekelesek?jelszo=titok123`, {
      headers: { Authorization: `Bearer ${fixedTokens(practice)["minta.anna"]}` },
    }));
    const text = await res.text();
    expect(res.status).toBe(500);
    expect(JSON.parse(text).gyakorlo.kod).toBe("belso-hiba");
    expect(text).not.toContain("titok123");
    expect(lines).toEqual(["GET /ellenorzo/v3/sajat/Ertekelesek 500"]);
  });
});
