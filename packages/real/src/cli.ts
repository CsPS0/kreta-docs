import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { runReal, type RealIo } from "./run.ts";

/** The real computer: network, terminal, browser and signals. Only this file talks to the real Kréta. */
export function realIo(): RealIo {
  const lines = console[Symbol.asyncIterator]();
  return {
    dataset: loadDataset(join(import.meta.dir, "..", "..", "..", "data")),
    fetch: globalThis.fetch,
    now: () => new Date(),
    sleep: (ms) => Bun.sleep(ms),
    print: (line) => console.log(line),
    openBrowser: (url) => {
      const command =
        process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler", url] : [process.platform === "darwin" ? "open" : "xdg-open", url];
      try {
        Bun.spawn(command, { stdout: "ignore", stderr: "ignore" });
      } catch {
        // the address is printed anyway
      }
    },
    readLine: async () => String((await lines.next()).value ?? ""),
    onExit: (handler) => {
      let leaving = false;
      const leave = () => {
        // a second Ctrl+C does not wait for Kréta any longer
        if (leaving) process.exit(130);
        leaving = true;
        console.log("Kijelentkezés a Krétából... (még egy Ctrl+C: kilépés azonnal)");
        void handler().finally(() => process.exit(130));
      };
      process.on("SIGINT", leave);
      process.on("SIGTERM", leave);
    },
    serve: ({ port, fetch }) => {
      // the last guard: Bun's own error page would show the request
      const server = Bun.serve({ hostname: "127.0.0.1", port, fetch, error: () => new Response(null, { status: 500 }) });
      return { port: server.port ?? port, stop: () => void server.stop(true) };
    },
  };
}

if (import.meta.main) {
  const code = await runReal(process.argv.slice(2), realIo());
  if (code !== 0) process.exit(code);
}
