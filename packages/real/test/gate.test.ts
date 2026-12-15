import { describe, expect, test } from "bun:test";
import { createGate } from "../src/gate.ts";
import { createKey } from "../src/key.ts";

const PORT = 4020;
const now = new Date("2026-12-15T10:00:00Z");
const key = createKey(now);
const auth = { Authorization: `Bearer ${key.key}` };
const EXT = "abcdefghijklmnopabcdefghijklmnop";
const call = (host: string, headers: Record<string, string> = {}, method = "GET") =>
  new Request(`http://${host}/ellenorzo/V3/Sajat/Ertekelesek`, { method, headers });
const codeOf = async (r: Response | null) => (r ? ((await r.json()) as { valodi: { kod: string } }).valodi.kod : null);

describe("the gate", () => {
  const gate = createGate({ port: PORT, key });

  test("this computer's own addresses with the key pass", () => {
    for (const host of [`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`]) expect(gate.check(call(host, auth))).toBeNull();
    expect(gate.check(call(`127.0.0.1:${PORT}`, { ...auth, "Sec-Fetch-Site": "same-origin" }))).toBeNull();
  });

  test("a foreign host is refused, with or without the key", async () => {
    for (const host of ["evil.example:4020", "127.0.0.1:9999", "localhost.evil.example:4020"]) {
      const r = gate.check(call(host, auth));
      expect(r?.status).toBe(400);
      expect(await codeOf(r)).toBe("idegen-cim");
    }
  });

  test("a web page is refused even with the key", async () => {
    const pages: Record<string, string>[] = [{ Origin: "https://evil.example" }, { "Sec-Fetch-Site": "cross-site" }, { "Sec-Fetch-Site": "same-site" }];
    for (const headers of pages) {
      const r = gate.check(call(`127.0.0.1:${PORT}`, { ...auth, ...headers }));
      expect(r?.status).toBe(403);
      expect(await codeOf(r)).toBe("weboldal");
      expect(r?.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });

  test("no key, another run's key or a changed key is refused", async () => {
    const other = createKey(now);
    const changed = key.key.slice(0, -1) + (key.key.endsWith("A") ? "B" : "A");
    for (const header of [undefined, `Bearer ${other.key}`, `Bearer ${changed}`, key.key, "Bearer "]) {
      const r = gate.check(call(`127.0.0.1:${PORT}`, header === undefined ? {} : { Authorization: header }));
      expect(r?.status).toBe(401);
      expect(await codeOf(r)).toBe("kulcs");
    }
  });

  test("an allowed extension passes with the key, and only it gets CORS", async () => {
    const withExt = createGate({ port: PORT, key, extensionId: EXT });
    const origin = `chrome-extension://${EXT}`;
    const ok = call(`127.0.0.1:${PORT}`, { ...auth, Origin: origin, "Sec-Fetch-Site": "cross-site" });
    expect(withExt.check(ok)).toBeNull();
    expect(withExt.finish(ok, new Response("x")).headers.get("Access-Control-Allow-Origin")).toBe(origin);
    expect(await codeOf(withExt.check(call(`127.0.0.1:${PORT}`, { Origin: origin })))).toBe("kulcs");
    expect(await codeOf(withExt.check(call(`127.0.0.1:${PORT}`, { ...auth, Origin: `chrome-extension://${"b".repeat(32)}` })))).toBe("weboldal");
    const pre = withExt.check(call(`127.0.0.1:${PORT}`, { Origin: origin, "Access-Control-Request-Method": "GET" }, "OPTIONS"));
    expect(pre?.status).toBe(204);
    expect(pre?.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    expect(pre?.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
    expect(gate.finish(call(`127.0.0.1:${PORT}`, auth), new Response("x")).headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  test("a Firefox extension ID works, a malformed one stops the start", () => {
    const uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const ff = createGate({ port: PORT, key, extensionId: uuid });
    expect(ff.check(call(`127.0.0.1:${PORT}`, { ...auth, Origin: `moz-extension://${uuid}` }))).toBeNull();
    for (const bad of ["abc", "ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP", "https://evil.example"])
      expect(() => createGate({ port: PORT, key, extensionId: bad })).toThrow("Érvénytelen bővítményazonosító");
  });

  test("the key looks like a Kréta token and tells nothing about the student", () => {
    const parts = key.key.split(".");
    expect(parts).toHaveLength(3);
    const payload = JSON.parse(Buffer.from(parts[1]!, "base64url").toString()) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(["exp", "iat", "iss", "kreta:institute_code", "kreta:user_name", "role"]);
    expect(payload["kreta:institute_code"]).toBe("gyakorloiskola");
    expect(payload.exp).toBe(Math.floor(now.getTime() / 1000) + 12 * 3600);
    expect(createKey(now).key).not.toBe(key.key);
  });
});
