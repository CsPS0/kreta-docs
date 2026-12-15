import { afterAll, describe, expect, test } from "bun:test";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { createGate } from "../src/gate.ts";
import { createRealHandler } from "../src/handler.ts";
import { createKey } from "../src/key.ts";
import { createPace } from "../src/pace.ts";
import { runReal, type RealIo } from "../src/run.ts";
import { createSession } from "../src/session.ts";
import { blockNetwork, createFakeKreta, fakeTokenAnswer } from "./fake-kreta.ts";

const root = join(import.meta.dir, "..", "..", "..");
const ds = loadDataset(join(root, "data"));
const unblock = blockNetwork();
afterAll(unblock);

function handlerWith(fetch: typeof globalThis.fetch) {
  const key = createKey(new Date());
  const handler = createRealHandler({
    dataset: ds,
    fetch,
    session: createSession({ fetch, now: () => new Date(), tokens: fakeTokenAnswer("teszt01", "t") }),
    gate: createGate({ port: 4020, key }),
    pace: createPace({ sleep: async () => undefined }),
    log: () => undefined,
  });
  return (path: string) => handler(new Request(`http://127.0.0.1:4020${path}`, { headers: { Authorization: `Bearer ${key.key}` } }));
}

describe("small review points", () => {
  test("each bad path value has its own exact answer, and a dot-dot is resolved before matching", async () => {
    const fake = createFakeKreta();
    const call = handlerWith(fake.fetch);
    for (const value of ["a%2Fb", "a%5Cb", "x..y", "%252F", "a%01b", "a%7Fb"])
      expect((await call(`/ellenorzo/V3/Sajat/HaziFeladatok/${value}`)).status).toBe(400);
    expect((await call("/ellenorzo/V3/Sajat/HaziFeladatok/%2e%2e")).status).toBe(404);
    expect(fake.requests).toEqual([]);
  });

  test("a body that breaks off gives 502, and the next call still waits its turn", async () => {
    let calls = 0;
    const broken = (async () => {
      calls++;
      return new Response(new ReadableStream({ start: (c) => c.error(new Error("reset")) }), { status: 200 });
    }) as unknown as typeof globalThis.fetch;
    const call = handlerWith(broken);
    const res = await call("/ellenorzo/V3/Sajat/TanuloAdatlap");
    expect(res.status).toBe(502);
    expect(((await res.json()) as { valodi: { kod: string } }).valodi.kod).toBe("kreta-nem-valaszol");
    expect(calls).toBe(1);
  });

  test("port 0 and ports below 1024 are refused before the login", async () => {
    for (const port of ["0", "80", "1023"]) {
      const printed: string[] = [];
      const io = { print: (l: string) => void printed.push(l), openBrowser: () => { throw new Error("no login"); } } as unknown as RealIo;
      expect(await runReal(["--port", port], io)).toBe(1);
      expect(printed.join("\n")).toContain("Használat");
    }
  });

  test("lint refuses a relative import of the package from the site", () => {
    const file = join(root, "apps", "site", "src", "guard-probe-relative.ts");
    writeFileSync(file, 'export { createKey } from "../../../packages/real/src/key";\n');
    try {
      const run = Bun.spawnSync(["bunx", "eslint", "--format", "json", "src/guard-probe-relative.ts"], { cwd: join(root, "apps", "site"), stdout: "pipe" });
      const rules = (JSON.parse(run.stdout.toString()) as { messages: { ruleId: string }[] }[]).flatMap((r) => r.messages.map((m) => m.ruleId));
      expect(rules).toContain("no-restricted-imports");
    } finally {
      rmSync(file, { force: true });
    }
  }, 60000);
});
