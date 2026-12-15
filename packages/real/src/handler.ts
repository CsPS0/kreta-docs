import type { Dataset } from "@kreta-docs/schema";
import { findOperation } from "@kreta-docs/server";
import { refusal, type Gate } from "./gate.ts";
import { APP_HEADERS } from "./kreta.ts";
import type { Pace } from "./pace.ts";
import type { Session } from "./session.ts";

const GROUPS = new Set(["mobile", "eadmin", "dkt-mobil"]);
const BAD_VALUE = /[/\\%\u0000-\u001f\u007f]|\.\./;

export function createRealHandler(options: {
  dataset: Dataset;
  fetch: typeof fetch;
  session: Session;
  gate: Gate;
  pace: Pace;
  log: (line: string) => void;
}): (request: Request) => Promise<Response> {
  const { dataset, fetch, session, gate, pace, log } = options;

  const forward = async (request: Request): Promise<Response> => {
    const refused = (status: number, kod: string, uzenet: string) => {
      log(`${request.method} (elutasítva) ${status}`);
      return refusal(status, kod, uzenet);
    };
    const url = new URL(request.url);
    const match = findOperation(dataset, request.method, url.pathname);
    if ("status" in match && match.status === 404) return refused(404, "ismeretlen", "Ezt a címet nem ismerjük, ezért nem küldjük tovább.");
    if ("status" in match) return refused(403, "nem-olvaso", "Csak olvasó kéréseket küldünk tovább.");
    const { endpoint, operation, params } = match;
    if (operation.method !== "GET" || operation.effect !== "read" || endpoint.address !== "confirmed" || !GROUPS.has(endpoint.group))
      return refused(403, "nem-olvaso", "Csak a mobil, az üzenet és a DKT mobil csoport biztos című olvasó GET kéréseit küldjük tovább.");
    const values = Object.values(params);
    if (values.some((v) => v === "" || BAD_VALUE.test(v))) return refused(400, "ervenytelen-ertek", "Az útvonal egyik értéke nem megengedett karaktert tartalmaz.");

    let i = 0;
    const path = endpoint.path.split("/").map((seg) => (/^\{[^}]*\}$/.test(seg) ? encodeURIComponent(values[i++]!) : seg)).join("/");
    const host = endpoint.host === "school" ? `${session.instituteCode}.e-kreta.hu` : endpoint.host;
    // the real token goes to Kréta only, even if a data file names another host
    if (!/^[a-z0-9-]+\.e-kreta\.hu$/.test(host)) return refused(403, "nem-kreta-cim", "Ennek a végpontnak az adatfájl szerint nem Kréta a címe, ezért nem küldjük tovább.");
    const query = new URLSearchParams(url.search).toString();
    const upstream = `https://${host}${path}${query ? `?${query}` : ""}`;

    let res: Response;
    let body: ArrayBuffer | undefined;
    try {
      res = await pace.run(async () => {
        const headers: Record<string, string> = { Authorization: `Bearer ${await session.accessToken()}`, ...APP_HEADERS };
        for (const name of ["Accept", "Accept-Language"]) {
          const value = request.headers.get(name);
          if (value !== null) headers[name] = value;
        }
        const answer = await fetch(upstream, { headers, redirect: "manual", signal: AbortSignal.timeout(20000) });
        // the body is read in the same turn, so the next call waits for it and a broken body is an error here
        body = await answer.arrayBuffer();
        return answer;
      });
    } catch {
      log(`GET ${endpoint.path} 502`);
      return refusal(502, "kreta-nem-valaszol", "A Kréta nem válaszolt, vagy a token frissítése nem sikerült.");
    }
    log(`GET ${endpoint.path} ${res.status}`);
    if (body === undefined) return res; // the pace's own refusal: Kréta was not called
    if (res.status >= 300 && res.status < 400) return refusal(502, "atiranyitas", "A Kréta átirányított; nem követjük.");
    const headers = new Headers();
    for (const name of ["Content-Type", "Content-Length"]) {
      const value = res.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    return new Response(body, { status: res.status, headers });
  };

  return async (request) => gate.finish(request, gate.check(request) ?? (await forward(request)));
}
