import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { practiceFetch } from "./practice-fetch.mjs";

const palaDir = process.env.PALA_DIR;
const base = process.env.PRACTICE_BASE;

if (!palaDir) {
  console.log("PALA_DIR not set, skipping Pala extension test.");
} else if (base) {
  const timedBase = `${new URL(base).origin}/_ido/most`;

  const realFetch = globalThis.fetch;
  const cookies = new Map();
  let clientRequests = 0;

  // Enforce local-only requests and browser cookie persistence across redirects.
  const localGuardedFetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const target = new URL(req.url);
    assert.equal(target.hostname, "127.0.0.1", `Blocked outbound host in Pala test: ${target.hostname}`);
    clientRequests += 1;
    const headers = new Headers(req.headers);
    if (cookies.size > 0) {
      const cookieHeader = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
      headers.set("Cookie", headers.has("Cookie") ? `${headers.get("Cookie")}; ${cookieHeader}` : cookieHeader);
    }
    const res = await realFetch(new Request(req, { headers }));
    for (const raw of res.headers.getSetCookie?.() ?? []) {
      const [pair] = raw.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    return res;
  };

  globalThis.fetch = localGuardedFetch;
  const wrappedFetch = practiceFetch(timedBase);

  const memStorage = new Map();
  const chromeStub = {
    storage: {
      local: {
        async get(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          const out = {};
          for (const k of list) if (memStorage.has(k)) out[k] = memStorage.get(k);
          return out;
        },
        async set(obj) {
          for (const [k, v] of Object.entries(obj)) memStorage.set(k, v);
        },
        async remove(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          for (const k of list) memStorage.delete(k);
        },
      },
    },
  };

  const sandbox = {
    window: {},
    chrome: chromeStub,
    navigator: { locks: { request: (_name, fn) => fn() } },
    fetch: wrappedFetch,
    URL,
    URLSearchParams,
    AbortSignal,
    Headers,
    Request,
    Response,
    TextEncoder,
    TextDecoder,
    Date,
    Math,
    JSON,
    Error,
    Promise,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    encodeURIComponent,
    decodeURIComponent,
    console,
    crypto: globalThis.crypto,
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;

  const source = readFileSync(join(palaDir, "extension", "shared", "kreta_api.js"), "utf8");
  vm.runInNewContext(source, sandbox, { filename: "kreta_api.js" });

  const { KretaApi } = sandbox;
  assert(KretaApi, "KretaApi should be attached to sandbox");

  const session = await KretaApi.login("gyakorloiskola", "minta.anna", "gyakorlo");
  assert(session?.access_token, "Pala login must return access_token");

  const studentData = await KretaApi.getStudentData("gyakorloiskola", session.access_token);
  assert(studentData.student?.Nev, "Expected student profile");
  assert(Array.isArray(studentData.grades) && studentData.grades.length > 0, "Expected non-empty grades");
  assert(Array.isArray(studentData.timetable) && studentData.timetable.length > 0, "Expected non-empty timetable");
  assert(Array.isArray(studentData.groupAverages) && studentData.groupAverages.length > 0, "Expected non-empty groupAverages");

  console.log(`REQUESTS=${clientRequests}`);
}
