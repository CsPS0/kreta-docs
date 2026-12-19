import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset, type Dataset } from "@kreta-docs/schema";
import { createGate } from "../src/gate.ts";
import { createRealHandler } from "../src/handler.ts";
import { createKey } from "../src/key.ts";
import { createPace } from "../src/pace.ts";
import { cleanFindings } from "../src/report.ts";
import { runReal, type RealIo } from "../src/run.ts";
import { createSession } from "../src/session.ts";
import { blockNetwork, createFakeKreta, fakeTokenAnswer } from "./fake-kreta.ts";

const ds = loadDataset(join(import.meta.dir, "..", "..", "..", "data"));
const unblock = blockNetwork();
afterAll(unblock);
const RETURN = "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect";
const revocations = (fake: ReturnType<typeof createFakeKreta>) =>
  fake.requests.filter((r) => r.url.endsWith("/connect/revocation")).map((r) => new URLSearchParams(r.body).get("token"));

function io(fake: ReturnType<typeof createFakeKreta>, serve: RealIo["serve"]) {
  const printed: string[] = [];
  let opened = 0;
  let loginUrl = "";
  const value: RealIo = {
    dataset: ds,
    fetch: fake.fetch,
    now: () => new Date("2026-12-15T10:00:00Z"),
    sleep: async () => undefined,
    print: (l) => void printed.push(l),
    openBrowser: (url) => void ((loginUrl = url), opened++),
    readLine: async () => `${RETURN}?code=K&state=${new URL(loginUrl).searchParams.get("state")}`,
    onExit: () => undefined,
    serve,
  };
  return { value, printed, opened: () => opened };
}

describe("review fixes", () => {
  test("a busy port is found before the login, so no token is ever made", async () => {
    const fake = createFakeKreta();
    const t = io(fake, () => {
      throw new Error("Failed to start server. Is port 4020 in use?");
    });
    expect(await runReal([], t.value)).toBe(1);
    expect(t.printed.join("\n")).toContain("foglalt");
    expect(t.opened()).toBe(0);
    expect(fake.requests).toEqual([]);
  });

  test("tokens without a valid school code are logged out at once", async () => {
    const fake = createFakeKreta();
    const bad = fakeTokenAnswer("x!", "bad");
    fake.setAnswer("/connect/token", 200, bad);
    fake.setAnswer("/connect/revocation", 200, "");
    const t = io(fake, ({ port }) => ({ port, stop: () => undefined }));
    expect(await runReal([], t.value)).toBe(1);
    expect(t.printed.join("\n")).toContain("intézménykód");
    expect(revocations(fake)).toEqual([bad.refresh_token, bad.access_token]);
  });

  test("a school code with an inner hyphen is accepted, a host or a stray hyphen is not", () => {
    const now = () => new Date();
    const fake = createFakeKreta();
    expect(createSession({ fetch: fake.fetch, now, tokens: fakeTokenAnswer("abcde-fghij", "t") }).instituteCode).toBe("abcde-fghij");
    for (const bad of ["evil.example", "-abc", "abc-", "a--b-", "ab"])
      expect(() => createSession({ fetch: fake.fetch, now, tokens: fakeTokenAnswer(bad, "t") })).toThrow("intézménykód");
  });

  test("the real token goes only to a Kréta host, whatever the data says", async () => {
    const fake = createFakeKreta();
    const messages = ds.endpoints.find((e) => e.group === "eadmin" && e.address === "confirmed" && !e.path.includes("{") && e.operations.some((o) => o.method === "GET" && o.effect === "read"))!;
    const changed: Dataset = { ...ds, endpoints: ds.endpoints.map((e) => (e === messages ? { ...e, host: "evil.example" } : e)) };
    const key = createKey(new Date());
    const handler = createRealHandler({
      dataset: changed,
      fetch: fake.fetch,
      session: createSession({ fetch: fake.fetch, now: () => new Date(), tokens: fakeTokenAnswer("teszt01", "t") }),
      gate: createGate({ port: 4020, key }),
      pace: createPace({ sleep: async () => undefined }),
      log: () => undefined,
    });
    const res = await handler(new Request(`http://127.0.0.1:4020${messages.path}`, { headers: { Authorization: `Bearer ${key.key}` } }));
    expect(res.status).toBe(403);
    expect(fake.requests).toEqual([]);
  });

  test("a logout during a refresh logs out the new tokens", async () => {
    const fake = createFakeKreta();
    const next = fakeTokenAnswer("teszt01", "second");
    fake.setAnswer("/connect/token", 200, next);
    fake.setAnswer("/connect/revocation", 200, "");
    const session = createSession({ fetch: fake.fetch, now: () => new Date(), tokens: fakeTokenAnswer("teszt01", "first", 10) });
    const pending = session.accessToken();
    await session.revoke();
    await pending;
    expect(revocations(fake)).toEqual([next.refresh_token, next.access_token]);
  });

  test("the report shows no single-word key and no item count spread over list items", () => {
    const extra = (path: string, field: string) => ({ path: `${path}.${field}`, kind: "extra" as const, field });
    expect(cleanFindings([extra("$.Tantargyak", "Kovacs"), extra("$.Tantargyak", "a1b2c3d4"), extra("$.Tantargyak", "UjMezo"), extra("$.Tantargyak", "cimzettKod")])).toEqual([
      { path: "$.Tantargyak.UjMezo", kind: "extra" },
      { path: "$.Tantargyak.cimzettKod", kind: "extra" },
      { path: "$.Tantargyak.{kulcs}", kind: "extra" },
    ]);
    const names = ["AnnaKiss", "BelaNagy", "CiliToth", "DoraKovacs", "EmilSzabo", "FeriHorvath", "GaborVarga"];
    expect(cleanFindings(names.map((n, i) => extra(`$[${i}]`, n)))).toEqual([{ path: "$[].{5+ ismeretlen kulcs}", kind: "extra" }]);
    expect(cleanFindings([0, 1, 2].map((i) => extra(`$[${i}]`, "UjMezo")))).toEqual([{ path: "$[].UjMezo", kind: "extra" }]);
  });

  test("the report file is git-ignored", async () => {
    const run = Bun.spawnSync(["git", "check-ignore", "kreta-ellenorzes-2026-12-15.json"], { cwd: join(import.meta.dir, "..", "..", "..") });
    expect(run.exitCode).toBe(0);
  });
});
