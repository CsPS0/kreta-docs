import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { startLogin } from "../src/login.ts";
import { runReal, type RealIo } from "../src/run.ts";
import { blockNetwork, createFakeKreta, fakeTokenAnswer } from "./fake-kreta.ts";

const ds = loadDataset(join(import.meta.dir, "..", "..", "..", "data"));
const unblock = blockNetwork();
afterAll(unblock);
const RETURN = "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect";

describe("login on Kréta's own page", () => {
  test("the login address has every parameter, with new random values each time", () => {
    const a = new URL(startLogin().url);
    const b = new URL(startLogin().url);
    expect(a.origin + a.pathname).toBe("https://idp.e-kreta.hu/connect/authorize");
    const p = a.searchParams;
    expect(p.get("prompt")).toBe("login");
    expect(p.get("response_type")).toBe("code");
    expect(p.get("client_id")).toBe("kreta-ellenorzo-student-mobile-ios");
    expect(p.get("redirect_uri")).toBe(RETURN);
    expect(p.get("code_challenge_method")).toBe("S256");
    expect(p.get("scope")).toContain("kreta-ellenorzo-webapi.public");
    for (const name of ["code_challenge", "nonce", "state"]) {
      expect(p.get(name)?.length).toBeGreaterThan(20);
      expect(b.searchParams.get(name)).not.toBe(p.get(name));
    }
  });

  test("the code exchange sends the verifier that matches the challenge", async () => {
    const login = startLogin();
    const state = new URL(login.url).searchParams.get("state")!;
    const challenge = new URL(login.url).searchParams.get("code_challenge")!;
    const fake = createFakeKreta();
    fake.setAnswer("/connect/token", 200, fakeTokenAnswer("teszt01", "t"));
    const tokens = await login.finish(`${RETURN}?code=KOD123&state=${state}`, fake.fetch);
    expect(tokens.refresh_token).toBe("refresh-t");
    const form = new URLSearchParams(fake.requests[0]!.body);
    expect(fake.requests[0]!.url).toBe("https://idp.e-kreta.hu/connect/token");
    expect(form.get("grant_type")).toBe("authorization_code");
    expect(form.get("code")).toBe("KOD123");
    expect(form.get("redirect_uri")).toBe(RETURN);
    expect(form.get("client_id")).toBe("kreta-ellenorzo-student-mobile-ios");
    const verifier = form.get("code_verifier")!;
    expect(verifier).toHaveLength(43);
    expect(createHash("sha256").update(verifier).digest("base64url")).toBe(challenge);
  });

  test("a wrong address is refused without echoing it, and nothing is sent", async () => {
    const login = startLogin();
    const state = new URL(login.url).searchParams.get("state")!;
    const fake = createFakeKreta();
    for (const pasted of [
      `https://evil.example/ellenorzo-student/prod/oauthredirect?code=TITOK&state=${state}`,
      `${RETURN}?code=TITOK&state=masik`,
      `${RETURN}?state=${state}`,
      `${RETURN}?code=TITOK&code=TITOK2&state=${state}`,
      "nem cim TITOK",
    ]) {
      let message = "";
      await login.finish(pasted, fake.fetch).catch((e: Error) => void (message = e.message));
      expect(message).toBe("Ez nem a Kréta visszatérési címe ehhez a belépéshez.");
    }
    expect(fake.requests).toEqual([]);
  });

  test("the login page's own address is refused with a pointer to the right one", async () => {
    const login = startLogin();
    const fake = createFakeKreta();
    let message = "";
    await login.finish(`${login.url.replace("/connect/authorize?", "/connect/authorize/callback?")}&suppressed_prompt=login`, fake.fetch)
      .catch((e: Error) => void (message = e.message));
    expect(message).toContain("mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect");
    expect(fake.requests).toEqual([]);
  });
});

describe("the real command", () => {
  function io(pasted: (url: string) => string) {
    const fake = createFakeKreta();
    fake.setAnswer("/connect/token", 200, fakeTokenAnswer("teszt01", "t"));
    fake.setAnswer("/connect/revocation", 200, "");
    const printed: string[] = [];
    let loginUrl = "";
    let exit: (() => Promise<void>) | undefined;
    let handler: ((r: Request) => Promise<Response>) | undefined;
    let stopped = 0;
    const value: RealIo = {
      dataset: ds,
      fetch: fake.fetch,
      now: () => new Date("2026-12-15T10:00:00Z"),
      sleep: async () => undefined,
      print: (line) => void printed.push(line),
      openBrowser: (url) => void (loginUrl = url),
      readLine: async () => pasted(loginUrl),
      onExit: (h) => void (exit = h),
      serve: ({ port, fetch }) => {
        handler = fetch;
        return { port, stop: () => void stopped++ };
      },
    };
    return { value, fake, printed, exit: () => exit!(), call: (r: Request) => handler!(r), stopped: () => stopped };
  }

  test("logs in, prints the key, forwards with it, and logs out once on exit", async () => {
    const t = io((url) => `${RETURN}?code=KOD123&state=${new URL(url).searchParams.get("state")}`);
    expect(await runReal([], t.value)).toBe(0);
    const out = t.printed.join("\n");
    const key = /Kulcs: (\S+)/.exec(out)?.[1];
    expect(key).toBeDefined();
    expect(out).toContain("http://127.0.0.1:4020");
    t.fake.setAnswer("/ellenorzo/V3/Sajat/TanuloAdatlap", 200, {});
    const res = await t.call(new Request("http://127.0.0.1:4020/ellenorzo/V3/Sajat/TanuloAdatlap", { headers: { Authorization: `Bearer ${key}` } }));
    expect(res.status).toBe(200);
    for (const secret of ["KOD123", "refresh-t", fakeTokenAnswer("teszt01", "t").access_token, "oauthredirect?code"]) expect(out).not.toContain(secret);

    await t.exit();
    await t.exit();
    const revokes = t.fake.requests.filter((r) => r.url.endsWith("/connect/revocation"));
    expect(revokes.map((r) => new URLSearchParams(r.body).get("token_type_hint"))).toEqual(["refresh_token", "access_token"]);
    expect(t.stopped()).toBeGreaterThan(0);
  });

  test("a bad pasted address ends the run with an error and no Kréta call", async () => {
    const t = io(() => "https://evil.example/?code=TITOK");
    expect(await runReal([], t.value)).toBe(1);
    expect(t.printed.join("\n")).toContain("Ez nem a Kréta visszatérési címe");
    expect(t.printed.join("\n")).not.toContain("TITOK");
    expect(t.fake.requests).toEqual([]);
  });

  test("options: --port and --bovitmeny are checked before the login", async () => {
    const bad = io(() => "");
    expect(await runReal(["--port", "x"], bad.value)).toBe(1);
    expect(await runReal(["--bovitmeny", "rossz"], bad.value)).toBe(1);
    expect(await runReal(["--ismeretlen"], bad.value)).toBe(1);
    expect(bad.printed.join("\n")).toContain("Használat: bun run real");
    const good = io((url) => `${RETURN}?code=K&state=${new URL(url).searchParams.get("state")}`);
    expect(await runReal(["--port", "4031"], good.value)).toBe(0);
    expect(good.printed.join("\n")).toContain("http://127.0.0.1:4031");
  });
});
