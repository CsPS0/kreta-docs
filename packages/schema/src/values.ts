import { z } from "zod";

// Values that stand in more than one data file, each with its one rule.

const HTTPS_LINK = /^https:\/\/[^\s/?#@\\]+\.[^\s/?#@\\]+([/?#]\S*)?$/;
/** The only links the site shows. A user name before the host is refused, as it could pass for the host. */
export const HttpsUrlSchema = z.string().refine((s) => HTTPS_LINK.test(s) && URL.canParse(s), {
  error: (i) => `"${i.input}" is not an https link`,
});

const DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
/** A year, a month or a day that exists. */
export function isDate(date: string): boolean {
  const m = DATE.exec(date);
  if (!m) return false;
  const [, year, month = "01", day = "01"] = m;
  const time = new Date(`${year}-${month}-${day}T00:00:00Z`);
  return !Number.isNaN(time.getTime()) && time.toISOString().slice(0, 10) === `${year}-${month}-${day}`;
}
export const DaySchema = z.string().refine((s) => s.length === "YYYY-MM-DD".length && isDate(s), {
  error: (i) => `"${i.input}" is not a whole date (YYYY-MM-DD)`,
});

/** The day in Hungary, where the data is written: on a machine in UTC, such as the CI, it begins an hour or two later. */
export const dayInHungary = (now = new Date()): string =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Budapest", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** The name of an app, which is also the name of its folder. */
export const SlugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase letters, digits and single dashes");
