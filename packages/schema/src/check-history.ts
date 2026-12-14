import type { Problem } from "./check.ts";
import type { Dataset } from "./types.ts";

export const HISTORY_FILE = "history.yaml";

const DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
const HTTPS_LINK = /^https:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/;

/** A year, a month or a day that exists. */
function isDate(date: string): boolean {
  const m = DATE.exec(date);
  if (!m) return false;
  const [, year, month = "01", day = "01"] = m;
  const time = new Date(`${year}-${month}-${day}T00:00:00Z`);
  return !Number.isNaN(time.getTime()) && time.toISOString().slice(0, 10) === `${year}-${month}-${day}`;
}

/** "ekreta-docs-v3" for https://github.com/bczsalba/ekreta-docs-v3, the same name that repos.yaml gives it. */
const repositoryOf = (url: string): string | undefined =>
  /^https:\/\/github\.com\/[^/]+\/([^/?#]+)/.exec(url)?.[1]?.toLowerCase();

/** `today` is a whole date. A year or a month is in the future only if it has not begun. */
export function checkHistory(ds: Dataset, today: string): Problem[] {
  const known = new Set([...ds.apps.map((a) => a.slug), ...ds.sources.map((s) => repositoryOf(s.url))]);
  const inFuture = (date: string) => date > today.slice(0, date.length);
  const problems: Problem[] = [];
  let previous = "";

  (ds.history ?? []).forEach((event, i) => {
    const add = (message: string) =>
      problems.push({ file: HISTORY_FILE, message: `history[${i}] "${event.title}": ${message}` });

    for (const key of ["title", "text", "note"] as const) if (event[key]?.trim() === "") add(`${key} is empty`);

    if (!isDate(event.date)) add(`"${event.date}" is not a date (YYYY, YYYY-MM or YYYY-MM-DD)`);
    else {
      // As text, a year comes before its months and a month before its days.
      if (event.date < previous) add(`${event.date} stands after ${previous}`);
      // A date that is wrong anyway says nothing about the order of the entries after it.
      if (inFuture(event.date)) add(`${event.date} is in the future`);
      else previous = event.date;
    }

    for (const slug of event.apps ?? []) if (!known.has(slug)) add(`unknown app "${slug}"`);

    for (const { url, readOn } of event.sources) {
      if (!HTTPS_LINK.test(url)) add(`"${url}" is not an https link`);
      if (!isDate(readOn) || readOn.length !== today.length) add(`readOn "${readOn}" is not a whole date`);
      else if (inFuture(readOn)) add(`readOn ${readOn} is in the future`);
    }
  });
  return problems;
}
