import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const bin = join(import.meta.dir, "..", "src", "bin.ts");
const run = (...args: string[]) => Bun.spawnSync([process.execPath, bin, ...args], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });

describe("the kreta-docs program", () => {
  for (const args of [[], ["ismeretlen"]])
    test(`'${args.join(" ")}' prints the usage and exits 1`, () => {
      const res = run(...args);
      expect(res.exitCode).toBe(1);
      expect(res.stdout.toString() + res.stderr.toString()).toContain("Használat: kreta-docs <gyakorlo|valodi|ellenorzes>");
    });

  test("gyakorlo starts the practice server", async () => {
    const child = Bun.spawn([process.execPath, bin, "gyakorlo", "--port", "0"], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    try {
      const reader = child.stdout.getReader();
      let out = "";
      while (!/http:\/\/127\.0\.0\.1:\d+/.test(out)) {
        const { value, done } = await reader.read();
        if (done) break;
        out += new TextDecoder().decode(value);
      }
      const address = out.match(/http:\/\/127\.0\.0\.1:\d+/)![0];
      const res = await fetch(`${address}/.well-known/openid-configuration`, { headers: { Host: new URL(address).host } });
      expect(res.status).toBe(200);
    } finally {
      child.kill();
      await child.exited;
    }
  }, 30000);
});
