import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Code } from "@/components/Code";

const textOf = (html: string) => html.replace(/<[^>]*>/g, "").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&").replaceAll("&#x27;", "'");

test("colours each language with the site's code colours and keeps the text as it is", () => {
  const samples = {
    csharp: 'public class Handler { int n = 1; // note\n  string s = "x"; }',
    dart: "final client = http.Client(); // note\nvoid main() => print('x');",
    json: '{\n  "Uid": 42,\n  "Nev": "Minta Anna"\n}',
    bash: "bun run practice --port 4010\n# a comment",
  } as const;
  for (const [lang, code] of Object.entries(samples)) {
    const html = renderToStaticMarkup(<Code code={code} lang={lang as keyof typeof samples} />);
    expect({ lang, text: textOf(html) }).toEqual({ lang, text: code });
    expect({ lang, coloured: /color:var\(--color-code-token-(keyword|string|constant|comment|function)\)/.test(html) }).toEqual({ lang, coloured: true });
  }
});

test("a block without a language stays plain text", () =>
  expect(renderToStaticMarkup(<Code code={"a <b>"} />)).toBe("a &lt;b&gt;"));
