import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";

const root = join(import.meta.dir, "..", "..", "..");
const ds = loadDataset(join(root, "data"));

function hasCommand(cmd: string, args: string[] = ["--version"]): boolean {
  const res = spawnSync(cmd, args, { stdio: "ignore" });
  return !res.error && res.status === 0;
}

const pythonCmd = hasCommand("python", ["--version"])
  ? "python"
  : hasCommand("python3", ["--version"])
    ? "python3"
    : null;
const dartAvailable = hasCommand("dart", ["--version"]);
const dotnetAvailable = hasCommand("dotnet", ["--version"]);

// In CI only the examples job, which installs Dart, Python and .NET, runs those clients.
const otherLanguages = process.env.CI !== "true" || process.env.REQUIRE_EXAMPLES === "1";

// CI sets REQUIRE_EXAMPLES=1: there a missing tool fails the run instead of skipping its client.
// PALA_DIR is not required: CI downloads no repository, so the Pala extension test runs only on a machine that has Pala.
if (process.env.REQUIRE_EXAMPLES === "1") {
  const missing = [!dartAvailable && "dart", !pythonCmd && "python", !dotnetAvailable && "dotnet"]
    .filter(Boolean);
  if (missing.length > 0) throw new Error(`REQUIRE_EXAMPLES=1, de hiányzik: ${missing.join(", ")}`);
}

let server: ReturnType<typeof Bun.serve> | undefined;
let serverRequests = 0;

beforeAll(() => {
  const handler = createPracticeServer({ dataset: ds, mode: "local" });
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      serverRequests += 1;
      return handler(req);
    },
  });
});

afterAll(() => {
  server?.stop(true);
});

function baseUrl(): string {
  return `http://127.0.0.1:${server!.port}`;
}

async function execAsync(cmd: string, args: string[], cwd: string) {
  const proc = Bun.spawn([cmd, ...args], {
    cwd,
    env: { ...process.env, PRACTICE_BASE: baseUrl() },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, output: `${stdout}\n${stderr}` };
}

async function runClient(cmd: string, args: string[], cwd: string) {
  const before = serverRequests;
  const { code, output } = await execAsync(cmd, args, cwd);
  if (code !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed (${code}):\n${output}`);
  }
  const match = /REQUESTS=(\d+)/.exec(output);
  expect(match, `Expected REQUESTS=<n> in output:\n${output}`).toBeTruthy();
  const clientCount = Number(match![1]);
  const handled = serverRequests - before;
  expect(handled).toBeGreaterThan(0);
  expect(handled).toBe(clientCount);
}

describe("example redirect helpers and test clients", () => {
  test("JS test client passes and sends every request to the local server", async () => {
    await runClient(process.execPath, ["examples/js/client.test.mjs"], root);
  });

  if (process.env.PALA_DIR) {
    test("Pala extension logs in and loads student data unchanged", async () => {
      await runClient(process.execPath, ["examples/js/pala-extension.test.mjs"], root);
    });
  } else {
    test("Pala extension test skips cleanly when PALA_DIR is unset", async () => {
      const { code, output } = await execAsync(process.execPath, ["examples/js/pala-extension.test.mjs"], root);
      expect(code).toBe(0);
      expect(output).toContain("skipping");
    });
  }

  {
    test.skipIf(!dartAvailable || !otherLanguages)(
      "Dart test client passes and hits the practice server for every request",
      async () => {
        const dartDir = join(root, "examples", "dart");
        const pub = await execAsync("dart", ["pub", "get"], dartDir);
        if (pub.code !== 0) {
          throw new Error(`dart pub get failed:\n${pub.output}`);
        }
        await runClient("dart", ["test", "--reporter=expanded"], dartDir);
      },
      60_000,
    );
  }

  test.skipIf(!pythonCmd || !otherLanguages)("Python test client passes and hits the practice server for every request", async () => {
    await runClient(pythonCmd!, ["-m", "unittest", "test_client.py"], join(root, "examples", "python"));
  });

  {
    test.skipIf(!dotnetAvailable || !otherLanguages)(
      "C# test client passes and hits the practice server for every request",
      async () => {
        await runClient(
          "dotnet",
          ["test", "--verbosity", "normal", "--logger", "console;verbosity=detailed"],
          join(root, "examples", "csharp"),
        );
      },
      60_000,
    );
  }
});
