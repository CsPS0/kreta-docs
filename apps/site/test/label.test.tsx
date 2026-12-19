import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Label } from "@/components/Label";

/** What a screen reader gets: hidden parts and markup removed. */
const read = (html: string) =>
  html.replace(/<span[^>]*aria-hidden="true"[^>]*>([^<]|<span[^>]*><\/span>)*<\/span>/g, "").replace(/<[^>]*>/g, "");

describe("Label", () => {
  test.each([
    [<Label key="" kind="effect" value="read" />, "olvasás"],
    [<Label key="" kind="effect" value="write" />, "módosítás"],
    [<Label key="" kind="effect" value="unknown" />, "hatása nem ismert"],
    [<Label key="" kind="confidence" value="verified" />, "ellenőrzött"],
    [<Label key="" kind="confidence" value="multiple" />, "több forrás"],
    [<Label key="" kind="confidence" value="single" />, "egy forrás"],
    [<Label key="" kind="confidence" value="old" />, "elavult"],
    [<Label key="" kind="state" value="called" />, "hívja"],
    [<Label key="" kind="state" value="defined-only" />, "benne van, de nem hívja"],
    [<Label key="" kind="state" value="docs-only" />, "csak a leírásában"],
    [<Label key="" kind="state" value="unchecked" />, "még nincs átnézve"],
    [<Label key="" kind="address" value="assumed" />, "feltételezett cím"],
    [<Label key="" kind="app-kind" value="library" />, "könyvtár"],
    [<Label key="" kind="status" value="working" />, "friss kiadása van"],
    [<Label key="" kind="status" value="retired" />, "valószínűleg már nem működik"],
    [<Label key="" kind="status" value="unknown" />, "nem ismert, működik-e"],
    [<Label key="" kind="history" value="kreta" />, "Kréta"],
    [<Label key="" kind="history" value="api" />, "API"],
    [<Label key="" kind="history" value="app" />, "Alkalmazás"],
    [<Label key="" kind="review" value={false} />, "ember még nem nézte át, hibás lehet"],
    [<Label key="" kind="method" value="GET" />, "GET"],
    [<Label key="" kind="method" value="DELETE" />, "DELETE"],
    [<Label key="" kind="method" value="unknown" />, "módszer nem ismert"],
  ])("%#: %p", (label, text) => expect(read(renderToStaticMarkup(label))).toBe(text));

  test("an unknown method shows a question mark", () =>
    expect(renderToStaticMarkup(<Label kind="method" value="unknown" />)).toContain(">?<"));

  test("a value the table does not know is a type error", () => {
    // @ts-expect-error "perhaps" is no effect
    void (<Label kind="effect" value="perhaps" />);
    // @ts-expect-error "read" is an effect, not a method
    void (<Label kind="method" value="read" />);
    // @ts-expect-error a reviewed endpoint has no label
    void (<Label kind="review" value={true} />);
  });
});
