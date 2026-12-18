// Checks the WCAG contrast of the colour tokens in src/app/globals.css.
// Run: node apps/site/scripts/check-contrast.mjs  (exit 1 when a pair is too weak or a token is in no pair)
import { readFileSync } from "node:fs";

const TEXT = 4.5;
const SHAPE = 3;

/** What is drawn on what. Add a pair when a colour is first used on a new background. */
const PAIRS = [
  ["ink", "paper", TEXT], ["soft", "paper", TEXT], ["link", "paper", TEXT], ["red", "paper", TEXT],
  ["ink", "sheet", TEXT], ["soft", "sheet", TEXT], ["link", "sheet", TEXT], ["red", "sheet", TEXT],
  ["chalk", "board", TEXT], ["chalk-soft", "board", TEXT],
  ["chalk", "board-well", TEXT], ["chalk-soft", "board-well", TEXT], // also code in a text on the board
  ["mark-ink", "mark", TEXT],
  ...["keyword", "string", "constant", "function", "comment"].map((kind) => [`code-token-${kind}`, "sheet", TEXT]),
  ["mark", "board", SHAPE], ["mark", "board-well", SHAPE], // focus outline
];

/** Hairlines between things that are told apart without them. */
const DECORATION = ["line", "board-line"];

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const HEX = "(#[0-9a-f]{6})";
const tokens = new Map();
for (const [, name, value] of css.matchAll(/--color-([\w-]+):\s*([^;]+);/g)) {
  const hex = new RegExp(`^${HEX}$`, "i").exec(value);
  if (!hex) throw new Error(`--color-${name}: expected #rrggbb, got "${value}"`);
  tokens.set(name, hex[1]);
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const problems = [];
for (const [front, back, least] of PAIRS) {
  if (!tokens.has(front) || !tokens.has(back)) throw new Error(`No token for ${front} on ${back}`);
  const ratio = contrast(tokens.get(front), tokens.get(back));
  const line = `${front} on ${back}: ${ratio.toFixed(2)} (at least ${least})`;
  console.log(`${ratio >= least ? "ok  " : "FAIL"} ${line}`);
  if (ratio < least) problems.push(line);
}

const covered = new Set([...PAIRS.flatMap(([front, back]) => [front, back]), ...DECORATION]);
for (const name of tokens.keys()) if (!covered.has(name)) problems.push(`--color-${name} is in no pair`);

if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n${problems.join("\n")}`);
  process.exit(1);
}
