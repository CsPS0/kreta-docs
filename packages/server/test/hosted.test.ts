import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { fixedTokens, signToken } from "../src/login/tokens.ts";
import { loadPractice } from "../src/practice.ts";

const root = join(import.meta.dir, "..", "..", "..");
const ds = loadDataset(join(root, "data"));
const practice = loadPractice(join(root, "data", "practice"));
const tokens = fixedTokens(practice);
const annaToken = tokens["minta.anna"]!;

function throwingBodyStream(): ReadableStream<Uint8Array> {
  return new ReadableStream({
    pull() {
      throw new Error("Request body MUST NOT be read in hosted mode on idp endpoints");
    },
  });
}

describe("hosted mode", () => {
  test("every idp endpoint returns 403 without reading the request body", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "hosted" });
    const idpEndpoints = ds.endpoints.filter((e) => e.group === "idp");
    expect(idpEndpoints.length).toBeGreaterThan(0);

    for (const ep of idpEndpoints) {
      const concretePath = ep.path.replace(/\{\}/g, "123");
      for (const op of ep.operations) {
        const method = op.method === "unknown" ? "GET" : op.method.toUpperCase();
        const needsBody = method === "POST" || method === "PUT" || method === "PATCH";
        let pulled = false;
        const body = needsBody
          ? new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(new Uint8Array([97]));
              },
              pull() {
                pulled = true;
                throw new Error(`Body was read on ${method} ${concretePath}`);
              },
            })
          : throwingBodyStream();

        const req = new Request(`http://127.0.0.1:4010${concretePath}`, {
          method,
          ...(needsBody ? { body, headers: { "Content-Type": "application/x-www-form-urlencoded" } } : {}),
        });
        const res = await server(req);
        expect({ id: ep.id, method, status: res.status }).toEqual({ id: ep.id, method, status: 403 });
        expect(req.bodyUsed).toBe(false);
        expect(pulled).toBe(false);
      }
    }
  });

  test("only fixed tokens work on mobile and eadmin; signed short-lived and invalid tokens return 401", async () => {
    const now = new Date("2026-12-14T12:00:00Z");
    const server = createPracticeServer({ dataset: ds, practice, mode: "hosted", realNow: () => now });
    const shortLived = signToken(practice.accounts[0]!, now);

    for (const path of ["/ellenorzo/V3/Sajat/Ertekelesek", "/api/v1/kommunikacio/postaladaelemek/sajat"]) {
      const ok = await server(
        new Request(`http://127.0.0.1:4010${path}`, { headers: { Authorization: `Bearer ${annaToken}` } }),
      );
      expect(ok.status).toBe(200);

      const rejectedShort = await server(
        new Request(`http://127.0.0.1:4010${path}`, { headers: { Authorization: `Bearer ${shortLived}` } }),
      );
      expect(rejectedShort.status).toBe(401);

      const rejectedBogus = await server(
        new Request(`http://127.0.0.1:4010${path}`, { headers: { Authorization: "Bearer ervenytelen" } }),
      );
      expect(rejectedBogus.status).toBe(401);
    }
  });

  test("writes are discarded across requests and reset returns 404", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "hosted" });
    const auth = { Authorization: `Bearer ${annaToken}` };

    const reset1 = await server(new Request("http://127.0.0.1:4010/_gyakorlo/reset", { method: "POST" }));
    expect(reset1.status).toBe(404);
    const reset2 = await server(new Request("http://127.0.0.1:4010/_szoba/teszt/_gyakorlo/reset", { method: "POST" }));
    expect(reset2.status).toBe(404);

    // Update contact email and verify TanuloAdatlap is unchanged on the next request
    const beforeStudent = (await (
      await server(new Request("http://127.0.0.1:4010/ellenorzo/V3/Sajat/TanuloAdatlap", { headers: auth }))
    ).json()) as { EmailCim: string };

    const writeRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/V3/Sajat/Elerhetoseg", {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ email: "uj@pelda.hu", telefonszam: "+36301112222" }),
      }),
    );
    expect(writeRes.status).toBe(200);

    const afterStudent = (await (
      await server(new Request("http://127.0.0.1:4010/ellenorzo/V3/Sajat/TanuloAdatlap", { headers: auth }))
    ).json()) as { EmailCim: string };
    expect(afterStudent.EmailCim).toBe(beforeStudent.EmailCim);
  });

  test("lassu waits at most 2 seconds and nothing is logged", async () => {
    const waits: number[] = [];
    const logs: string[] = [];
    const server = createPracticeServer({
      dataset: ds,
      practice,
      mode: "hosted",
      sleep: async (ms) => {
        waits.push(ms);
      },
      log: (line) => logs.push(line),
    });

    const slowRes = await server(
      new Request("http://127.0.0.1:4010/_helyzet/lassu/ellenorzo/V3/Sajat/Ertekelesek", {
        headers: { Authorization: `Bearer ${annaToken}` },
      }),
    );
    expect(slowRes.status).toBe(200);
    expect(waits).toHaveLength(1);
    expect(waits[0]!).toBeLessThanOrEqual(2000);

    await server(new Request("http://127.0.0.1:4010/connect/token", { method: "POST" }));
    await server(new Request("http://127.0.0.1:4010/nincs-ilyen"));
    await server(new Request("http://127.0.0.1:4010/ellenorzo/V3/Sajat/Ertekelesek"));
    expect(logs).toEqual([]);
  });
});
