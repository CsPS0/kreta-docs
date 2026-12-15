const ALLOWED = ["e-kreta.hu", "ekreta.hu", "kretamobile.blob.core.windows.net"];

function rewriteUrl(base, raw) {
  const b = new URL(base);
  const u = new URL(raw, b);
  const h = u.hostname.toLowerCase();
  if ((u.protocol === "http:" || u.protocol === "https:") && u.host === b.host) return u.toString();
  if (!ALLOWED.includes(h) && !h.endsWith(".e-kreta.hu") && !h.endsWith(".ekreta.hu")) {
    throw new Error(`A gyakorló segéd nem enged ki kérést ide: ${h || raw}`);
  }
  const prefix = b.pathname.replace(/\/+$/, "");
  return `${b.origin}${prefix}${u.pathname}${u.search}`;
}

/** Redirects Kréta requests to the practice server and blocks unknown hosts. */
export function practiceFetch(base, inner = globalThis.fetch) {
  return async (input, init = {}) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const manual = (init.redirect ?? req.redirect) === "manual";
    let method = (init.method ?? req.method).toUpperCase();
    const headers = new Headers(init.headers ?? req.headers);
    let body = "body" in init ? init.body : (input instanceof Request ? req.clone().body : undefined);
    let url = rewriteUrl(base, req.url);
    for (let hop = 0; hop < 10; hop++) {
      const res = await inner(url, { ...init, method, headers, body, redirect: "manual" });
      if (manual || res.status < 301 || res.status > 308 || res.status === 304 || res.status === 305 || res.status === 306) {
        return res;
      }
      const loc = res.headers.get("location");
      if (!loc) return res;
      url = rewriteUrl(base, new URL(loc, url).toString());
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && method !== "GET" && method !== "HEAD")) {
        method = "GET";
        body = undefined;
      }
    }
    throw new Error("A gyakorló segéd túl sok átirányítást kapott.");
  };
}
