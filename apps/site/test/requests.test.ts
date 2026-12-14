import { describe, expect, test } from "bun:test";
import { requestsInCss, requestsInHtml, requestsInJs } from "./requests";

describe("a request to another host is found", () => {
  test.each([
    '<img src="https://a.example/x.png">',
    '<img srcset="/x.png 1x, //a.example/x.png 2x">',
    '<link rel="stylesheet" href="//a.example/x.css">',
    '<p style="background:url(https://a.example/x.png)">',
    '<p style="background:url(\'https://a.example/x.png\')">',
    '<meta http-equiv="refresh" content="0;url=https://a.example/">',
    '<meta property="og:image" content="https://a.example/x.png">',
    '<script>fetch("https://a.example/x")</script>',
    "<style>p{background:url(https://a.example/x.png)}</style>",
  ])("%s", (html) => expect(requestsInHtml(html)).toHaveLength(1));

  test.each(["@import 'https://a.example/x.css';", "@import url(//a.example/x.css);", 'a{src:url("https://a.example/x")}'])(
    "%s", (css) => expect(requestsInCss(css)).toHaveLength(1));

  test.each([
    'fetch("https://a.example/x")', "import('//a.example/x.js')", 'import x from"https://a.example/x.js"',
    "s.src=`https://a.example/x.js`", 'new WebSocket("wss://a.example")', 'r.open("GET","https://a.example/x")',
  ])("%s", (js) => expect(requestsInJs(js)).toHaveLength(1));
});

test("the site's own files, links and plain mentions are not requests", () => {
  expect(requestsInHtml('<link href="/a.css"><a href="https://a.example/">x</a><script src="/_next/a.js"></script>')).toEqual([]);
  expect(requestsInCss("a{src:url(../media/x.woff2)} b{background:url(data:image/png;base64,AA//)}")).toEqual([]);
  expect(requestsInJs('fetch("/x"); throw Error("see https://react.dev/errors/1")')).toEqual([]);
});
