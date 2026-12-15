import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { fixedTokens } from "../src/login/tokens.ts";
import { loadPractice } from "../src/practice.ts";

const root = join(import.meta.dir, "..", "..", "..");
const ds = loadDataset(join(root, "data"));
const practice = loadPractice(join(root, "data", "practice"));
const BASE = "http://127.0.0.1:4010";
const local = () => createPracticeServer({ dataset: ds, practice, mode: "local" });
const form = (fields: Record<string, string>) => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(fields),
});

describe("small points of the review", () => {
  test("a wrong date is named, but its value is not repeated", async () => {
    const res = await local()(new Request(`${BASE}/ellenorzo/V3/Sajat/OrarendElemek?datumTol=2026-13-45`, {
      headers: { Authorization: `Bearer ${fixedTokens(practice)["minta.anna"]}` },
    }));
    const text = await res.text();
    expect(res.status).toBe(400);
    expect(text).toContain("datumTol");
    expect(text).not.toContain("2026-13-45");
  });

  test("PKCE: plain is refused, S256 and no PKCE at all are accepted", async () => {
    const server = local();
    const ask = (extra: Record<string, string>) => server(new Request(`${BASE}/connect/authorize?${new URLSearchParams({
      client_id: "c", response_type: "code", redirect_uri: "http://localhost/cb", ...extra,
    })}`));
    expect((await ask({ code_challenge: "abc", code_challenge_method: "plain" })).status).toBe(400);
    expect((await ask({ code_challenge: "abc" })).status).toBe(302);
    expect((await ask({ code_challenge: "abc", code_challenge_method: "S256" })).status).toBe(302);
    expect((await ask({})).status).toBe(302);
  });

  test("a refresh token works only for the client it was given to", async () => {
    const server = local();
    const token = async () => (await (await server(new Request(`${BASE}/connect/token`, form({
      grant_type: "password", client_id: "kliens-a", userName: "minta.anna", password: "gyakorlo", institute_code: "gyakorloiskola",
    })))).json() as { refresh_token: string }).refresh_token;

    const other = await server(new Request(`${BASE}/connect/token`, form({ grant_type: "refresh_token", client_id: "kliens-b", refresh_token: await token() })));
    expect(other.status).toBe(400);
    expect(await other.json()).toEqual({ error: "invalid_grant" });

    const same = await server(new Request(`${BASE}/connect/token`, form({ grant_type: "refresh_token", client_id: "kliens-a", refresh_token: await token() })));
    expect(same.status).toBe(200);
    const without = await server(new Request(`${BASE}/connect/token`, form({ grant_type: "refresh_token", refresh_token: await token() })));
    expect(without.status).toBe(200);
  });

  test("locally, a request for another host name is refused, so no address is built from it", async () => {
    const server = local();
    for (const host of ["mobil.e-kreta.hu", "evil.example"]) {
      const res = await server(new Request(`http://${host}/.well-known/openid-configuration`));
      expect(res.status).toBe(400);
      expect(await res.text()).not.toContain(host);
    }
    for (const host of ["127.0.0.1:4010", "localhost:4010", "[::1]:4010"]) {
      expect((await server(new Request(`http://${host}/.well-known/openid-configuration`))).status).toBe(200);
    }
  });

  test("the hosted copy does not serve the Kréta return page", async () => {
    const hosted = createPracticeServer({ dataset: ds, practice, mode: "hosted" });
    const res = await hosted(new Request(`${BASE}/ellenorzo-student/prod/oauthredirect?code=x&state=y`));
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain("mobil.e-kreta.hu");
  });
});
