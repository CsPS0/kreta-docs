import { existsSync, readFileSync } from "node:fs";
import { DataError } from "@kreta-docs/schema";
import { parse } from "yaml";
import { z } from "zod";

const obj = z.strictObject;

export const SituationSchema = obj({
  id: z.string().min(1),
  title: z.string().min(1),
  effect: z.string().min(1),
  source: obj({
    endpoint: z.string().optional(),
    url: z.string().optional(),
    note: z.string().optional(),
  }),
});

export type Situation = z.infer<typeof SituationSchema>;

const ARROWS_AND_MARKS = /[\u00A9\u00AE\u2122\u2190-\u21FF]/u;
const PICTOGRAPH = /\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\uFE0F\u20E3]/gu;

function hasEmoji(text: string): boolean {
  return (text.match(PICTOGRAPH) ?? []).some((m) => !ARROWS_AND_MARKS.test(m));
}

/** Loads error situations from data/practice/situations.yaml. */
export function loadSituations(file: string): Situation[] {
  if (!existsSync(file)) throw new DataError([`${file}: missing file`]);
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new DataError([`situations.yaml: ${(e as Error).message.split("\n")[0]}`]);
  }
  const result = z.array(SituationSchema).safeParse(raw);
  if (!result.success) {
    throw new DataError(result.error.issues.map((i) => `situations.yaml: ${i.path.join(".")}: ${i.message}`));
  }
  return result.data;
}

/** Validates situation uniqueness, emoji-freedom, and source attribution. */
export function checkSituations(situations: Situation[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const s of situations) {
    if (seen.has(s.id)) problems.push(`situations.yaml: duplicate id "${s.id}"`);
    seen.add(s.id);
    for (const txt of [s.id, s.title, s.effect, s.source.endpoint, s.source.url, s.source.note]) {
      if (txt && hasEmoji(txt)) problems.push(`situations.yaml (${s.id}): contains an emoji`);
    }
    const hasSource = Boolean(s.source.endpoint || s.source.url || s.source.note?.includes("Nem forrásból való"));
    if (!hasSource) {
      problems.push(`situations.yaml (${s.id}): source must name an endpoint, url, or Nem forrásból való`);
    }
  }
  return problems;
}
