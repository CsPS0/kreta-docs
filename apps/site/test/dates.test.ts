import { expect, test } from "bun:test";
import { huDate, huOnDay } from "@/lib/dates";

test.each([
  ["2015", "2015"],
  ["2022-11", "2022. november"],
  ["2022-11-07", "2022. november 7."],
  ["2026-01-31", "2026. január 31."],
])("%p is written as %p", (date, text) => expect(huDate(date)).toBe(text));

test("the day on which something happened has its ending", () => {
  const onDay = (day: number) => huOnDay(`2026-12-${String(day).padStart(2, "0")}`);
  expect(onDay(14)).toBe("2026. december 14-én");
  expect(onDay(1)).toBe("2026. december 1-jén");
  expect(Array.from({ length: 31 }, (_, i) => i + 1).filter((day) => onDay(day).endsWith(`${day}-án`)))
    .toEqual([2, 3, 6, 8, 13, 16, 18, 20, 23, 26, 28, 30]);
});
