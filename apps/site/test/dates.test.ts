import { expect, test } from "bun:test";
import { huDate } from "@/lib/dates";

test.each([
  ["2015", "2015"],
  ["2022-11", "2022. november"],
  ["2022-11-07", "2022. november 7."],
  ["2026-01-31", "2026. január 31."],
])("%p is written as %p", (date, text) => expect(huDate(date)).toBe(text));
