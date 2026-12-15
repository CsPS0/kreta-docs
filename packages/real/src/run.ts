import type { Dataset } from "@kreta-docs/schema";
import { createGate, type Gate } from "./gate.ts";
import { createRealHandler } from "./handler.ts";
import { createKey } from "./key.ts";
import { startLogin } from "./login.ts";
import { createPace } from "./pace.ts";
import { createSession, type Session } from "./session.ts";

/** Everything the commands touch outside themselves, so the tests can run them against a fake Kréta. */
export type RealIo = {
  dataset: Dataset;
  fetch: typeof fetch;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  print: (line: string) => void;
  openBrowser: (url: string) => void;
  readLine: () => Promise<string>;
  onExit: (handler: () => Promise<void>) => void;
  serve: (options: { port: number; fetch: (request: Request) => Promise<Response> }) => { port: number; stop(): void };
};

const USAGE = "Használat: bun run real [--port <szám>] [--bovitmeny <azonosító>]";

/** Opens Kréta's login page and waits for the pasted address. Prints the reason and returns null on failure. */
export async function logIn(io: RealIo): Promise<Session | null> {
  const login = startLogin();
  io.print("Megnyitjuk a Kréta saját belépőoldalát. Ha nem nyílik meg, másold be ezt a címet a böngészőbe:");
  io.print(login.url);
  io.print("Lépj be ott (a captchát és a kétlépcsős azonosítást is ott végezd el).");
  io.print("A végén a böngésző egy mobil.e-kreta.hu/.../oauthredirect címre jut. Másold be ide azt a teljes címet, és nyomj Entert:");
  io.openBrowser(login.url);
  try {
    const tokens = await login.finish(await io.readLine(), io.fetch);
    return createSession({ fetch: io.fetch, now: io.now, tokens });
  } catch (err) {
    io.print((err as Error).message);
    return null;
  }
}

export async function runReal(argv: string[], io: RealIo): Promise<number> {
  let port = 4020;
  let extensionId: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = argv[i + 1];
    if (arg === "--port" && value !== undefined && /^\d{1,5}$/.test(value) && Number(value) <= 65535) port = Number(argv[++i]);
    else if (arg === "--bovitmeny" && value !== undefined) extensionId = argv[++i];
    else {
      io.print(`Ismeretlen vagy hibás kapcsoló: ${arg ?? ""}\n${USAGE}`);
      return 1;
    }
  }
  const key = createKey(io.now());
  let gate: Gate;
  try {
    gate = createGate({ port, key, extensionId });
  } catch (err) {
    io.print(`${(err as Error).message}\n${USAGE}`);
    return 1;
  }

  const session = await logIn(io);
  if (!session) return 1;
  const handler = createRealHandler({
    dataset: io.dataset,
    fetch: io.fetch,
    session,
    gate,
    pace: createPace({ sleep: io.sleep }),
    log: io.print,
  });
  const server = io.serve({ port, fetch: handler });
  io.onExit(async () => {
    server.stop();
    await session.revoke();
  });
  io.print(`Valódi fiók módja: http://127.0.0.1:${server.port}`);
  io.print(`Kulcs: ${key.key}`);
  io.print("Állítsd be a kliensedben ezt a címet alapcímnek (vagy használd a gyakorlószerver átirányító segédjét), a kulcsot pedig hozzáférési tokennek.");
  io.print("Csak olvasó kéréseket küldünk tovább, egyesével. Ctrl+C: kilépés és kijelentkezés a Krétából.");
  return 0;
}
