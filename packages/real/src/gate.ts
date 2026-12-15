import type { Key } from "./key.ts";

export type Gate = {
  /** null when the request may go on; otherwise the refusal (or the extension's preflight answer). */
  check(request: Request): Response | null;
  /** Adds CORS for the allowed extension, and nothing for anyone else. */
  finish(request: Request, response: Response): Response;
};

const CHROME_ID = /^[a-p]{32}$/;
const FIREFOX_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const refusal = (status: number, kod: string, uzenet: string): Response =>
  Response.json({ valodi: { kod, uzenet } }, { status });

export function createGate(options: { port: number; key: Key; extensionId?: string }): Gate {
  const { port, key, extensionId } = options;
  let extension: string | null = null;
  if (extensionId !== undefined) {
    if (CHROME_ID.test(extensionId)) extension = `chrome-extension://${extensionId}`;
    else if (FIREFOX_ID.test(extensionId)) extension = `moz-extension://${extensionId}`;
    else throw new Error("Érvénytelen bővítményazonosító. Chrome: 32 kisbetű a-tól p-ig; Firefox: UUID.");
  }
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]);

  return {
    check(request) {
      // a foreign name pointing at this computer (DNS rebinding) shows up as a foreign Host
      if (!hosts.has((request.headers.get("host") ?? new URL(request.url).host).toLowerCase()))
        return refusal(400, "idegen-cim", "A valódi fiók módja csak a 127.0.0.1, a localhost és a [::1] néven válaszol.");
      const origin = request.headers.get("origin");
      const fromExtension = extension !== null && origin === extension;
      const site = request.headers.get("sec-fetch-site");
      if ((origin !== null && !fromExtension) || (!fromExtension && site !== null && site !== "none" && site !== "same-origin"))
        return refusal(403, "weboldal", "Weboldal nem érheti el a valódi fiók módját.");
      if (fromExtension && request.method === "OPTIONS")
        return new Response(null, {
          status: 204,
          headers: { "Access-Control-Allow-Origin": extension!, "Access-Control-Allow-Headers": "Authorization, Accept, Accept-Language", "Access-Control-Allow-Methods": "GET", Vary: "Origin" },
        });
      if (!key.matches(request.headers.get("authorization")))
        return refusal(401, "kulcs", "Hiányzik vagy hibás a kulcs. Az indításkor kiírt kulcsot küldd Bearer tokenként.");
      return null;
    },
    finish(request, response) {
      if (extension === null || request.headers.get("origin") !== extension) return response;
      const headers = new Headers(response.headers);
      headers.set("Access-Control-Allow-Origin", extension);
      headers.set("Vary", "Origin");
      return new Response(response.body, { status: response.status, headers });
    },
  };
}
