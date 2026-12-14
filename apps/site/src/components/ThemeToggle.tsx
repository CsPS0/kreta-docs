"use client";

import { THEME_KEY } from "@/lib/theme";

function switchTheme() {
  const root = document.documentElement;
  const now = root.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const next = now === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Storage may be blocked; the choice then lasts until the page is left.
  }
}

/** Both names are in the page and the stylesheet shows the right one, so it is correct before React starts. */
export function ThemeToggle() {
  return (
    <button
      type="button"
      onClick={switchTheme}
      className="needs-script ml-auto min-h-touch rounded-control border border-line px-3.5 hover:border-ink"
    >
      <span className="dark:hidden">Sötét</span>
      <span className="hidden dark:inline">Világos</span>
      <span className="sr-only"> téma</span>
    </button>
  );
}
