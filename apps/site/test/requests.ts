const HOST = String.raw`(?:[a-z][a-z0-9+.-]*:)?//`;

/** An address on another host, at the start of a value or inside one, as in a srcset or a style. */
const OTHER_HOST = new RegExp(String.raw`(?:^|[\s,;=("'])${HOST}`, "i");

const CSS_REQUEST = new RegExp(String.raw`(?:url\(|@import)\s*["']?${HOST}[^"')\s]*`, "gi");

/**
 * Only an address written straight into a call or an assignment that loads something. A bundle also
 * holds addresses that nothing loads (links in error messages), so a bare address proves nothing.
 */
const JS_REQUEST = new RegExp(
  String.raw`(?:\b(?:fetch|import|importScripts|Worker|SharedWorker|WebSocket|EventSource|sendBeacon)\(|\bfrom|\.(?:src|srcset|href|action)\s*=|\.open\(\s*["'][A-Z]+["']\s*,)\s*["'${"`"}]${HOST}[^"'${"`"}]*`,
  "g",
);

const ATTRIBUTES = ["src", "srcset", "href", "action", "formaction", "data", "poster", "style", "content"];

export const isOtherHost = (value: string): boolean => OTHER_HOST.test(value);

export const requestsInCss = (css: string): string[] => css.match(CSS_REQUEST) ?? [];

export const requestsInJs = (js: string): string[] => js.match(JS_REQUEST) ?? [];

/** What a page would ask from another host. Links a reader may follow are not requests. */
export function requestsInHtml(html: string): string[] {
  const found: string[] = [];
  let script = "";
  let style = "";
  new HTMLRewriter()
    .on("*", {
      element(e) {
        if (e.tagName === "a") return;
        for (const name of ATTRIBUTES) {
          const value = e.getAttribute(name);
          if (value && isOtherHost(value)) found.push(`<${e.tagName} ${name}="${value}">`);
        }
      },
    })
    .on("script", { text: (t) => void (script += t.text) })
    .on("style", { text: (t) => void (style += t.text) })
    .transform(html);
  return [...found, ...requestsInJs(script), ...requestsInCss(style)];
}
