import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const cliPath = join(import.meta.dir, "..", "src", "cli.ts");

async function readFirstLine(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return buf.trim();
      buf += decoder.decode(value, { stream: true });
      const idx = buf.indexOf("\n");
      if (idx !== -1) return buf.slice(0, idx).trim();
    }
  } finally {
    reader.releaseLock();
  }
}

describe("practice CLI", () => {
  test("starts on 127.0.0.1 with --port 0, prints exact banner line, and answers requests", async () => {
    const proc = Bun.spawn(["bun", "run", cliPath, "--port", "0"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    try {
      const firstLine = await readFirstLine(proc.stdout);
      const match = /^Gyakorlószerver: (http:\/\/127\.0\.0\.1:(\d+))$/.exec(firstLine);
      expect(match).not.toBeNull();
      const url = match![1]!;
      const res = await fetch(`${url}/.well-known/openid-configuration`);
      expect(res.status).toBe(200);
    } finally {
      proc.kill();
      await proc.exited;
    }
  });

  test("exits with code 1 and Hungarian message when port is already in use", async () => {
    const occupied = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response("busy"),
    });
    try {
      const proc = Bun.spawn(["bun", "run", cliPath, "--port", String(occupied.port)], {
        stdout: "pipe",
        stderr: "pipe",
      });
      const exitCode = await proc.exited;
      const stderr = await new Response(proc.stderr).text();
      expect(exitCode).toBe(1);
      expect(stderr).toContain(`A(z) ${occupied.port} port foglalt. Adj meg másikat: --port <szám>`);
    } finally {
      occupied.stop(true);
    }
  });
});
