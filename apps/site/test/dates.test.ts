import { expect, test } from "bun:test";
import { huDate } from "@/lib/dates";

test.each([
  ["2022", "2022"], ["2022-11", "2022. november"], ["2026-12-03", "2026. december 3."],
])("%s is %s", (iso, text) => expect(huDate(iso)).toBe(text));
