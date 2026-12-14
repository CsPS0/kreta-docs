import { dayInHungary, isDate } from "@kreta-docs/schema";

export class ClockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClockError";
  }
}

export type Clock = {
  now: Date;
  today: string;
};

const DEFAULT_TODAY = "2026-11-09";
const SCHOOL_YEAR_START = "2026-08-31";
const DAY_MS = 86_400_000;

const budapestFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Budapest",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function parseDayParts(day: string): [number, number, number] {
  const [y, m, d] = day.split("-").map(Number);
  return [y!, m!, d!];
}

function budapestWallMs(utcMs: number): number {
  const parts = budapestFormatter.formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
}

function budapestOffsetMs(utcMs: number): number {
  return budapestWallMs(utcMs) - utcMs;
}

/** Converts a Europe/Budapest wall-clock date and time into a UTC Date. */
export function budapestLocalToUtc(day: string, hour: number, minute: number, second = 0): Date {
  const [y, m, d] = parseDayParts(day);
  const wallUtcMs = Date.UTC(y, m - 1, d, hour, minute, second);
  const firstGuess = wallUtcMs - budapestOffsetMs(wallUtcMs);
  const refined = wallUtcMs - budapestOffsetMs(firstGuess);
  return new Date(refined);
}

/** Formats a Date as an ISO 8601 UTC string without fractional milliseconds. */
export function toUtcIso(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Returns the UTC ISO timestamp of midnight at the start of the given Budapest calendar day. */
export function dayStart(day: string): string {
  return toUtcIso(budapestLocalToUtc(day, 0, 0, 0));
}

/** Returns the UTC ISO timestamp for a Budapest wall-clock HH:MM time on the given day. */
export function dayTime(day: string, hhmm: string): string {
  const [hh, mm] = hhmm.split(":").map(Number);
  return toUtcIso(budapestLocalToUtc(day, hh ?? 0, mm ?? 0, 0));
}

/** Resolves the effective clock from the /_ido prefix value and a real-time clock provider. */
export function clockFor(time: string | undefined, realNow: () => Date): Clock {
  if (time === undefined) {
    return { now: budapestLocalToUtc(DEFAULT_TODAY, 9, 10, 0), today: DEFAULT_TODAY };
  }
  if (time === "most") {
    const now = realNow();
    return { now, today: dayInHungary(now) };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(time) && isDate(time)) {
    return { now: budapestLocalToUtc(time, 9, 10, 0), today: time };
  }
  throw new ClockError(`Érvénytelen időpont a /_ido előtagban: "${time}".`);
}

const DATE_TIME_RE =
  /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+\- ]\d{2}:?\d{2})?)?$/;

/** Parses a query date string (plain Budapest day, ISO UTC, offset, or space-separated offset). */
export function readDate(text: string): Date | undefined {
  const trimmed = text.trim();
  const match = DATE_TIME_RE.exec(trimmed);
  if (!match) return undefined;

  const [, day, hh, mm, ss, ms, tz] = match;
  if (!day || !isDate(day)) return undefined;

  if (hh === undefined) {
    return budapestLocalToUtc(day, 0, 0, 0);
  }

  const hour = Number(hh);
  const minute = Number(mm);
  const second = Number(ss ?? "0");
  if (hour > 23 || minute > 59 || second > 59) return undefined;

  if (!tz) {
    const base = budapestLocalToUtc(day, hour, minute, second);
    const frac = ms ? Number(`0.${ms}`) * 1000 : 0;
    return new Date(base.getTime() + frac);
  }

  const normalizedTz = tz.startsWith(" ") ? `+${tz.slice(1)}` : tz;
  const iso = `${day}T${hh}:${mm}:${ss ?? "00"}${ms ? `.${ms}` : ""}${normalizedTz}`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function epochDay(day: string): number {
  const [y, m, d] = parseDayParts(day);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** Adds whole calendar days to a YYYY-MM-DD date string. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = parseDayParts(day);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Returns ISO weekday (1 = Monday .. 7 = Sunday) for a YYYY-MM-DD date string. */
export function weekdayOf(day: string): number {
  const [y, m, d] = parseDayParts(day);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** Maps any YYYY-MM-DD date into the 364-day practice school year, returning the shifted day and offset in days. */
export function intoSchoolYear(day: string): { day: string; shift: number } {
  const diff = epochDay(day) - epochDay(SCHOOL_YEAR_START);
  const years = Math.floor(diff / 364);
  const shift = years * 364;
  return { day: addDays(day, -shift), shift };
}
