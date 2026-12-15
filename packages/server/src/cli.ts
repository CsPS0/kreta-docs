import { loadDataset } from "@kreta-docs/schema";
import { dataDir } from "./data-dir.ts";
import { createPracticeServer } from "./handler.ts";

const USAGE = "Használat: bun run practice [--port <szám>]";

function parseArgs(argv: string[]): { port: number } {
  let port = 4010;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--port") {
      const raw = argv[++i];
      if (raw === undefined || !/^\d+$/.test(raw)) {
        console.error(`Érvénytelen port: ${raw ?? ""}\n${USAGE}`);
        process.exit(1);
      }
      const parsed = Number(raw);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
        console.error(`A port 0 és 65535 közötti egész szám lehet.\n${USAGE}`);
        process.exit(1);
      }
      port = parsed;
    } else {
      console.error(`Ismeretlen kapcsoló: ${arg}\n${USAGE}`);
      process.exit(1);
    }
  }
  return { port };
}

function isAddrInUse(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  if (code === "EADDRINUSE") return true;
  const msg = String((err as { message?: unknown }).message ?? "");
  return msg.includes("EADDRINUSE") || msg.toLowerCase().includes("port") && msg.toLowerCase().includes("in use");
}

/** Starts the local practice server; exits the process on a wrong option or a busy port. */
export function runPractice(argv: string[]): void {
  const { port } = parseArgs(argv);
  const dataset = loadDataset(dataDir());
  const fetch = createPracticeServer({
    dataset,
    mode: "local",
    log: (line) => console.log(line),
  });

  try {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port,
      fetch,
      // the last guard: Bun's own error page would show the request
      error: () => new Response(null, { status: 500 }),
    });
    console.log(`Gyakorlószerver: http://127.0.0.1:${server.port}`);
  } catch (err) {
    if (isAddrInUse(err)) {
      console.error(`A(z) ${port} port foglalt. Adj meg másikat: --port <szám>`);
      process.exit(1);
    }
    throw err;
  }
}

if (import.meta.main) runPractice(process.argv.slice(2));
