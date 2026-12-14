import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CodeSource } from "@/components/CodeSource";

test("a source links the line in the version that was read", () => {
  const html = renderToStaticMarkup(<CodeSource refs={[["pala", "docs/DEV.md", 54, "x"]]} />);
  expect(html).toMatch(/href="https:\/\/github\.com\/CsPS0\/pala\/blob\/[0-9a-f]{40}\/docs\/DEV\.md\?plain=1#L54"/);
});

test("an app that is not in the data stops the build", () => {
  expect(() => renderToStaticMarkup(<CodeSource refs={[["nincs-ilyen", "a.ts", 1, "x"]]} />)).toThrow("nincs-ilyen");
});
