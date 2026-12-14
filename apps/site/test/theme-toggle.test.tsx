import { afterEach, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeToggle } from "@/components/ThemeToggle";
import { THEME_KEY } from "@/lib/theme";

const BROWSER = ["document", "localStorage", "matchMedia"] as const;
const before = BROWSER.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);

afterEach(() => {
  for (const [name, descriptor] of before) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

/** Presses the real button in a page that has only what the button needs. */
function press(page: { theme?: string; systemIsDark?: boolean; setItem: (key: string, value: string) => void }) {
  const dataset = { theme: page.theme };
  const browser = {
    document: { documentElement: { dataset } },
    localStorage: { setItem: page.setItem },
    matchMedia: () => ({ matches: page.systemIsDark ?? false }),
  };
  for (const name of BROWSER) Object.defineProperty(globalThis, name, { configurable: true, value: browser[name] });
  ThemeToggle().props.onClick();
  return dataset.theme;
}

test("switches away from what is shown and stores the choice", () => {
  const stored: string[][] = [];
  const setItem = (...entry: string[]) => void stored.push(entry);
  expect(press({ setItem })).toBe("dark");
  expect(press({ systemIsDark: true, setItem })).toBe("light");
  expect(press({ systemIsDark: true, theme: "light", setItem })).toBe("dark");
  expect(stored).toEqual([[THEME_KEY, "dark"], [THEME_KEY, "light"], [THEME_KEY, "dark"]]);
});

test("still switches when storage is blocked", () =>
  expect(press({ setItem: () => { throw new Error("storage is blocked"); } })).toBe("dark"));

test("its name says what it will do", () => {
  const spoken = renderToStaticMarkup(<ThemeToggle />)
    .replace(/<span aria-hidden="true">[^<]*<\/span>/g, "").replace(/<[^>]*>/g, "|").split("|").filter(Boolean);
  expect(spoken).toEqual(["Váltás sötét témára", "Váltás világos témára"]);
});
