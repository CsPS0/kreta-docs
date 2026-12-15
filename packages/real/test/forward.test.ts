import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset, type Endpoint } from "@kreta-docs/schema";
import { createGate } from "../src/gate.ts";
import { createRealHandler } from "../src/handler.ts";
import { createKey } from "../src/key.ts";
import { createPace } from "../src/pace.ts";
import { createSession } from "../src/session.ts";
import { blockNetwork, createFakeKreta, fakeTokenAnswer } from "./fake-kreta.ts";

const ds = loadDataset(join(import.meta.dir, "..", "..", "..", "data"));
const unblock = blockNetwork();
afterAll(unblock);

const PORT = 4020;
const SCHOOL = "teszt01";
const op = (group: string, method: string, effect: string, extra: (e: Endpoint) => boolean = () => true) =>
  ds.endpoints.find((e) => e.group === group && extra(e) && e.operations.some((o) => o.method === method && o.effect === effect))!;
const messages = op("eadmin", "GET", "read", (e) => e.address === "confirmed" && !e.path.includes("{"));
const messageWrite = op("eadmin", "POST", "write");
const idpRead = op("idp", "GET", "read", (e) => e.address === "confirmed");
const globalRead = op("global", "GET", "read", (e) => e.address === "confirmed");
const grades = ds.endpoints.find((e) => e.path.toLowerCase() === "/ellenorzo/v3/sajat/ertekelesek")!.path;
const dktRead = ds.endpoints.find((e) => e.group === "dkt-mobil" && e.operations.some((o) => o.method === "POST" && o.effect === "read"))!;

function setup(options: { expiresIn?: number; nowMs?: number } = {}) {
  const fake = createFakeKreta();
  const pauses: number[] = [];
  const log: string[] = [];
  let nowMs = options.nowMs ?? Date.parse("2026-12-15T10:00:00Z");
  const now = () => new Date(nowMs);
  const key = createKey(now());
  const session = createSession({ fetch: fake.fetch, now, tokens: fakeTokenAnswer(SCHOOL, "first", options.expiresIn) });
  const pace = createPace({ sleep: async (ms) => void pauses.push(ms) });
  const handler = createRealHandler({ dataset: ds, fetch: fake.fetch, session, gate: createGate({ port: PORT, key }), pace, log: (l) => log.push(l) });
  const call = (path: string, method = "GET") =>
    handler(new Request(`http://127.0.0.1:${PORT}${path}`, { method, headers: { Authorization: `Bearer ${key.key}`, Accept: "application/json", Cookie: "a=b", "X-Extra": "1" } }));
  return { fake, pauses, log, call, advance: (ms: number) => void (nowMs += ms) };
}

describe("forwarding reads to Kréta", () => {
  test("a grades request reaches the school's host with the allowed headers only", async () => {
    const s = setup();
    s.fake.setAnswer("/ellenorzo/V3/Sajat/Ertekelesek", 200, [{ Uid: "secret-uid-1" }], { "Set-Cookie": "k=v", "X-Kreta": "1" });
    const res = await s.call("/ellenorzo/v3/sajat/ertekelesek?datumTol=2026-12-14&datumIg=2026-12-20");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ Uid: "secret-uid-1" }]);
    expect([...res.headers.keys()].filter((h) => h !== "content-length" && h !== "content-type")).toEqual([]);
    expect(res.headers.get("content-type")).toBe("application/json");
    const sent = s.fake.requests[0]!;
    expect(sent.url).toBe(`https://${SCHOOL}.e-kreta.hu${grades}?datumTol=2026-12-14&datumIg=2026-12-20`);
    expect(sent.headerNames).toEqual(["accept", "apikey", "authorization", "user-agent"]);
    expect(sent.authorization).toContain("Bearer ey");
    expect(s.log).toEqual([`GET ${grades} 200`]);
  });

  test("a message request reaches eugyintezes", async () => {
    const s = setup();
    s.fake.setAnswer(messages.path, 200, []);
    expect((await s.call(messages.path)).status).toBe(200);
    expect(new URL(s.fake.requests[0]!.url).hostname).toBe("eugyintezes.e-kreta.hu");
  });

  test("writes, non-GET reads, idp and global reads, unknown paths and bad values never reach Kréta", async () => {
    const s = setup();
    const cases: [string, string][] = [
      [messageWrite.path.replace(/\{[^}]*\}/g, "1"), "POST"],
      [dktRead.path.replace(/\{[^}]*\}/g, "1"), "POST"],
      [idpRead.path, "GET"],
      [globalRead.path, "GET"],
      ["/ellenorzo/V3/Sajat/Nincsilyen", "GET"],
      ["/ellenorzo/V3/Sajat/HaziFeladatok/a%2Fb", "GET"],
      ["/ellenorzo/V3/Sajat/HaziFeladatok/a%5Cb", "GET"],
      ["/ellenorzo/V3/Sajat/HaziFeladatok/x..y", "GET"],
      ["/ellenorzo/V3/Sajat/HaziFeladatok/%252F", "GET"],
      ["/ellenorzo/V3/Sajat/HaziFeladatok/%2e%2e", "GET"],
      ["/ellenorzo/V3/Sajat/HaziFeladatok/a%01b", "GET"],
      ["/ellenorzo/V3/Sajat/HaziFeladatok/a%7Fb", "GET"],
    ];
    for (const [path, method] of cases) {
      const res = await s.call(path, method);
      expect([400, 403, 404]).toContain(res.status);
    }
    expect((await s.call("/ellenorzo/V3/Sajat/HaziFeladatok/a%2Fb")).status).toBe(400);
    expect((await s.call(messageWrite.path.replace(/\{[^}]*\}/g, "1"), "POST")).status).toBe(403);
    expect(s.fake.requests).toEqual([]);
  });

  test("a good path value is encoded into the endpoint's own template", async () => {
    const s = setup();
    await s.call("/ellenorzo/v3/sajat/hazifeladatok/abc%201");
    expect(s.fake.requests[0]!.url).toBe(`https://${SCHOOL}.e-kreta.hu/ellenorzo/v3/sajat/HaziFeladatok/abc%201`);
  });

  test("a redirect is not followed and a cookie is not passed on", async () => {
    const s = setup();
    s.fake.setAnswer("/ellenorzo/V3/Sajat/Ertekelesek", 302, "", { Location: "https://evil.example/x", "Set-Cookie": "k=v" });
    const res = await s.call("/ellenorzo/V3/Sajat/Ertekelesek");
    expect(res.status).toBe(502);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(s.fake.requests).toHaveLength(1);
  });

  test("an expiring token is refreshed once for two waiting requests", async () => {
    const s = setup({ expiresIn: 30 });
    s.fake.setAnswer("/connect/token", 200, fakeTokenAnswer(SCHOOL, "second"));
    s.fake.setAnswer("/ellenorzo/V3/Sajat/Ertekelesek", 200, []);
    await Promise.all([s.call("/ellenorzo/V3/Sajat/Ertekelesek"), s.call("/ellenorzo/V3/Sajat/Ertekelesek")]);
    const refreshes = s.fake.requests.filter((r) => r.url.endsWith("/connect/token"));
    expect(refreshes).toHaveLength(1);
    expect(refreshes[0]!.url).toBe("https://idp.e-kreta.hu/connect/token");
    expect(new URLSearchParams(refreshes[0]!.body).get("grant_type")).toBe("refresh_token");
    expect(new URLSearchParams(refreshes[0]!.body).get("refresh_token")).toBe("refresh-first");
    const reads = s.fake.requests.filter((r) => r.url.includes("Ertekelesek"));
    expect(reads).toHaveLength(2);
    for (const r of reads) expect(r.authorization).toBe(`Bearer ${fakeTokenAnswer(SCHOOL, "second").access_token}`);
  });

  test("calls are paced, and a 429 or three errors in a row stop the mode", async () => {
    const s = setup();
    s.fake.setAnswer("/ellenorzo/V3/Sajat/Ertekelesek", 200, []);
    for (let i = 0; i < 3; i++) await s.call("/ellenorzo/V3/Sajat/Ertekelesek");
    expect(s.pauses).toEqual([1000, 1000]);

    s.fake.failNext(429);
    expect((await s.call("/ellenorzo/V3/Sajat/Ertekelesek")).status).toBe(429);
    const stopped = await s.call("/ellenorzo/V3/Sajat/Ertekelesek");
    expect(stopped.status).toBe(503);
    expect(((await stopped.json()) as { valodi: { kod: string } }).valodi.kod).toBe("leallt");
    expect(s.fake.requests).toHaveLength(4);

    const t = setup();
    t.fake.setAnswer("/ellenorzo/V3/Sajat/Ertekelesek", 200, []);
    for (let i = 0; i < 3; i++) t.fake.failNext(500);
    for (let i = 0; i < 3; i++) await t.call("/ellenorzo/V3/Sajat/Ertekelesek");
    expect((await t.call("/ellenorzo/V3/Sajat/Ertekelesek")).status).toBe(503);
    expect(t.fake.requests).toHaveLength(3);
  });

  test("the log holds no token, query value or body", async () => {
    const s = setup({ expiresIn: 30 });
    s.fake.setAnswer("/connect/token", 200, fakeTokenAnswer(SCHOOL, "second"));
    s.fake.setAnswer("/ellenorzo/V3/Sajat/Ertekelesek", 200, [{ Nev: "TITKOS-NEV" }]);
    await s.call("/ellenorzo/V3/Sajat/Ertekelesek?datumTol=2026-12-14");
    await s.call("/ellenorzo/V3/Sajat/HaziFeladatok/TITKOS-AZON%2F");
    const text = s.log.join("\n");
    for (const secret of ["TITKOS", "2026-12-14", "refresh-", "Bearer", SCHOOL, fakeTokenAnswer(SCHOOL, "second").access_token.slice(0, 20)])
      expect(text).not.toContain(secret);
  });
});
