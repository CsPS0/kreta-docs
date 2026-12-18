import { createCssVariablesTheme, createHighlighterCoreSync } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import bash from "shiki/langs/bash.mjs";
import csharp from "shiki/langs/csharp.mjs";
import dart from "shiki/langs/dart.mjs";
import http from "shiki/langs/http.mjs";
import javascript from "shiki/langs/javascript.mjs";
import json from "shiki/langs/json.mjs";
import python from "shiki/langs/python.mjs";

export type Lang = "bash" | "csharp" | "dart" | "http" | "javascript" | "json" | "python";

// The colours are the --color-code-* tokens of globals.css; a kind of token without one keeps the text colour.
const THEME = createCssVariablesTheme({ name: "kreta-docs", variablePrefix: "--color-code-" });
const highlighter = createHighlighterCoreSync({
  themes: [THEME],
  langs: [bash, csharp, dart, http, javascript, json, python],
  engine: createJavaScriptRegexEngine(),
});

const ITALIC = 1;

/** Code coloured by its language when the site is built, for inside a <pre>. Without a language it stays plain. */
export function Code({ code, lang }: { code: string; lang?: Lang }) {
  if (!lang) return code;
  return highlighter.codeToTokensBase(code, { lang, theme: "kreta-docs" }).map((line, i) => (
    <span key={i}>
      {i > 0 && "\n"}
      {line.map((t, j) => (
        <span key={j} style={{ color: t.color, fontStyle: (t.fontStyle ?? 0) & ITALIC ? "italic" : undefined }}>{t.content}</span>
      ))}
    </span>
  ));
}
