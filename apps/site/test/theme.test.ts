import { expect, test } from "bun:test";
import { THEME_SCRIPT } from "@/lib/theme";

function themeAfter(getItem: () => string | null): string | undefined {
  const dataset: { theme?: string } = {};
  new Function("localStorage", "document", THEME_SCRIPT)({ getItem }, { documentElement: { dataset } });
  return dataset.theme;
}

test("a stored choice is applied before the page is drawn", () => {
  expect(themeAfter(() => "dark")).toBe("dark");
  expect(themeAfter(() => "light")).toBe("light");
});

test("without a usable choice the system decides", () => {
  expect(themeAfter(() => null)).toBeUndefined();
  expect(themeAfter(() => "purple")).toBeUndefined();
  expect(themeAfter(() => { throw new Error("storage is blocked"); })).toBeUndefined();
});
