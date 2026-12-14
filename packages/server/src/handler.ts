import { join } from "node:path";
import { confidenceOf, type Dataset, type Endpoint, type Group, type Operation } from "@kreta-docs/schema";
import { gyakorloHeader, jsonAnswer, practiceError } from "./answer.ts";
import { createChangesStore, createEmptyChanges, type Changes } from "./changes.ts";
import { ClockError, clockFor, type Clock } from "./clock.ts";
import { createLoginAnswerers, readToken, renderOauthRedirectPage } from "./login/index.ts";
import { createMessageAnswerers } from "./messages/index.ts";
import { createMobileAnswerers } from "./mobile/index.ts";
import { loadPractice, type Account, type Practice } from "./practice.ts";
import { PrefixError, readPrefixes } from "./prefix.ts";
import { findOperation } from "./route.ts";

const COVERED_GROUPS = new Set<Group>(["idp", "mobile", "eadmin", "global", "config"]);
const DEFAULT_ROOM = "alapertelmezett";
const OAUTH_LANDING_PATHS = new Set([
  "/ellenorzo-student/prod/oauthredirect",
  "/ellenorzo-guardian/prod/oauthredirect",
]);

let cachedDefaultPractice: Practice | undefined;
function defaultPractice(): Practice {
  if (!cachedDefaultPractice) {
    cachedDefaultPractice = loadPractice(join(import.meta.dir, "..", "..", "..", "data", "practice"));
  }
  return cachedDefaultPractice;
}

export type Call = {
  request: Request;
  params: Record<string, string>;
  query: URLSearchParams;
  base: string;
  origin: string;
  room: string;
  clock: Clock;
  account?: Account;
  changes: Changes;
  endpoint: Endpoint;
  operation: Operation;
  mode: "local" | "hosted";
};

export type Answerer = (call: Call) => Response | Promise<Response>;

export type PracticeServerOptions = {
  dataset: Dataset;
  practice?: Practice;
  mode: "local" | "hosted";
  log?: (line: string) => void;
  realNow?: () => Date;
  answerers?: Map<string, Answerer>;
};

function withCors(response: Response, request: Request): Response {
  const origin = request.headers.get("Origin");
  if (!origin) return response;

  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Credentials", "true");
  headers.set("Access-Control-Expose-Headers", "X-Gyakorlo");
  headers.append("Vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function preflightResponse(request: Request): Response {
  const reqHeaders = request.headers.get("Access-Control-Request-Headers");
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": reqHeaders || "Authorization, Content-Type, apiKey, User-Agent, X-Requested-With",
    "Access-Control-Max-Age": "86400",
  });
  return withCors(new Response(null, { status: 204, headers }), request);
}

function defaultSampleAnswer(
  endpoint: Endpoint,
  operation: Operation,
  dataset: Dataset,
  confidence: ReturnType<typeof confidenceOf>,
  assumed: boolean,
): Response {
  if (operation.response) {
    const isList = operation.response.endsWith("[]");
    const name = isList ? operation.response.slice(0, -2) : operation.response;
    const fieldList = dataset.fields.find((f) => f.name === name);
    if (!fieldList) {
      return practiceError(501, "nem-ismert", "A válasz mezőlistája nem található.", {
        "X-Gyakorlo": gyakorloHeader({ confidence, assumed }),
      });
    }
    const payload = isList ? [fieldList.sample] : fieldList.sample;
    const header = gyakorloHeader({
      source: "minta",
      confidence,
      assumed,
      noEffect: operation.effect === "write",
    });
    return jsonAnswer(payload, 200, { "X-Gyakorlo": header });
  }

  const isCalledWrite =
    operation.effect === "write" &&
    endpoint.usage.some((u) => u.state === "called" && (u.method === operation.method || u.method === "unknown"));

  if (isCalledWrite) {
    const header = gyakorloHeader({
      source: "minta",
      confidence,
      assumed,
      unknownBody: true,
      noEffect: true,
    });
    return new Response(null, { status: 200, headers: { "X-Gyakorlo": header } });
  }

  return practiceError(501, "nem-ismert", "Ennek a végpontnak a válasza még nem ismert.", {
    "X-Gyakorlo": gyakorloHeader({ confidence, assumed }),
  });
}

/** Creates the HTTP request handler for the Kréta practice server. */
export function createPracticeServer(options: PracticeServerOptions): (request: Request) => Promise<Response> {
  const { dataset, mode, log, realNow = () => new Date() } = options;
  const practice = options.practice ?? defaultPractice();
  const store = createChangesStore();
  const answerers = createLoginAnswerers(practice, realNow);
  for (const [key, fn] of createMobileAnswerers(practice, dataset)) answerers.set(key, fn);
  for (const [key, fn] of createMessageAnswerers(practice, dataset)) answerers.set(key, fn);
  if (options.answerers) {
    for (const [key, fn] of options.answerers) answerers.set(key, fn);
  }

  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const finish = (response: Response): Response => {
      const finalized = withCors(response, request);
      log?.(`${request.method.toUpperCase()} ${url.pathname} ${finalized.status}`);
      return finalized;
    };

    if (request.method.toUpperCase() === "OPTIONS") {
      return finish(preflightResponse(request));
    }

    let prefixes: ReturnType<typeof readPrefixes>;
    let clock: Clock;
    try {
      prefixes = readPrefixes(url.pathname);
      clock = clockFor(prefixes.time, realNow);
    } catch (err) {
      if (err instanceof PrefixError) {
        return finish(practiceError(err.status, err.code, err.message));
      }
      if (err instanceof ClockError) {
        return finish(practiceError(400, "ervenytelen-ido", err.message));
      }
      throw err;
    }

    const cleanPath = prefixes.path.replace(/\/+$/, "").toLowerCase() || "/";
    if (mode === "local" && request.method.toUpperCase() === "POST" && cleanPath === "/_gyakorlo/reset") {
      store.resetChanges(prefixes.room);
      return finish(new Response(null, { status: 204 }));
    }

    if (request.method.toUpperCase() === "GET" && OAUTH_LANDING_PATHS.has(cleanPath)) {
      const html = renderOauthRedirectPage(`https://mobil.e-kreta.hu${cleanPath}${url.search}`);
      return finish(new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }));
    }

    const match = findOperation(dataset, request.method, prefixes.path);
    if ("status" in match) {
      if (match.status === 404) {
        return finish(practiceError(404, "nem-talalhato", "Ismeretlen végpont."));
      }
      return finish(
        practiceError(405, "nem-megengedett-modszer", "Ez a HTTP-módszer ezen a címen nem engedélyezett.", {
          Allow: match.allow.join(", "),
        }),
      );
    }

    const { endpoint, operation, params } = match;
    const confidence = confidenceOf(endpoint, dataset);
    const assumed = endpoint.address === "assumed";

    if (!COVERED_GROUPS.has(endpoint.group)) {
      return finish(
        practiceError(
          501,
          "nem-lefedett-csoport",
          `A(z) "${endpoint.group}" csoport még nincs lefedve a gyakorlószerverben.`,
          { "X-Gyakorlo": gyakorloHeader({ confidence, assumed }) },
        ),
      );
    }

    let account: Account | undefined;
    if (endpoint.group === "mobile" || endpoint.group === "eadmin") {
      const auth = readToken(request.headers.get("Authorization"), realNow(), practice);
      if (typeof auth === "string") {
        return finish(new Response(null, { status: 401 }));
      }
      account = auth;
    }

    const key = `${operation.method.toUpperCase()} ${endpoint.id}`;
    const custom = answerers.get(key);
    if (custom) {
      const room = prefixes.room ?? DEFAULT_ROOM;
      const changes =
        mode === "hosted" ? createEmptyChanges() : store.changesOf(room, account?.user ?? "anonymous");
      const call: Call = {
        request,
        params,
        query: url.searchParams,
        base: prefixes.base,
        origin: url.origin,
        room,
        clock,
        ...(account ? { account } : {}),
        changes,
        endpoint,
        operation,
        mode,
      };
      const res = await custom(call);
      if (!res.headers.has("X-Gyakorlo")) {
        const headers = new Headers(res.headers);
        headers.set("X-Gyakorlo", gyakorloHeader({ source: "szemelyek", confidence, assumed }));
        return finish(new Response(res.body, { status: res.status, statusText: res.statusText, headers }));
      }
      return finish(res);
    }

    return finish(defaultSampleAnswer(endpoint, operation, dataset, confidence, assumed));
  };
}
