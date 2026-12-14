import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { ClockError, clockFor, dayStart, intoSchoolYear, readDate } from "../src/clock.ts";
import { createPracticeServer } from "../src/handler.ts";

const ds = loadDataset(join(import.meta.dir, "..", "..", "..", "data"));

describe("clock", () => {
  test("clockFor defaults to 2026-11-09T08:10:00Z, supports most and YYYY-MM-DD, and rejects 2026-02-30", async () => {
    const fixedReal = new Date("2026-12-15T12:34:56Z");
    const def = clockFor(undefined, () => fixedReal);
    expect(def.today).toBe("2026-11-09");
    expect(def.now.toISOString()).toBe("2026-11-09T08:10:00.000Z");

    const nowClock = clockFor("most", () => fixedReal);
    expect(nowClock.now.toISOString()).toBe("2026-12-15T12:34:56.000Z");
    expect(nowClock.today).toBe("2026-12-15");

    const springDay = clockFor("2027-03-01", () => fixedReal);
    expect(springDay.today).toBe("2027-03-01");
    expect(springDay.now.toISOString()).toBe("2027-03-01T08:10:00.000Z");

    expect(() => clockFor("2026-02-30", () => fixedReal)).toThrow(ClockError);

    const server = createPracticeServer({ dataset: ds, mode: "local" });
    const badRes = await server(new Request("http://127.0.0.1:4010/_ido/2026-02-30/nonce"));
    expect(badRes.status).toBe(400);
  });

  test("dayStart handles CET and CEST transitions around Budapest midnight", () => {
    expect(dayStart("2026-10-06")).toBe("2026-10-05T22:00:00Z");
    expect(dayStart("2026-10-25")).toBe("2026-10-24T22:00:00Z");
    expect(dayStart("2026-10-26")).toBe("2026-10-25T23:00:00Z");
    expect(dayStart("2027-03-28")).toBe("2027-03-27T23:00:00Z");
    expect(dayStart("2027-03-29")).toBe("2027-03-28T22:00:00Z");
  });

  test("readDate parses plain Budapest day, UTC ISO, +02:00, space instead of plus, and rejects tegnap", () => {
    expect(readDate("2026-11-09")?.toISOString()).toBe("2026-11-08T23:00:00.000Z");
    expect(readDate("2026-11-09T00:00:00.000Z")?.toISOString()).toBe("2026-11-09T00:00:00.000Z");
    expect(readDate("2026-11-09T00:00:00+02:00")?.toISOString()).toBe("2026-11-08T22:00:00.000Z");
    expect(readDate("2026-11-09T00:00:00 02:00")?.toISOString()).toBe("2026-11-08T22:00:00.000Z");
    expect(readDate("tegnap")).toBeUndefined();
  });

  test("intoSchoolYear shifts by multiples of 364 days while preserving weekday", () => {
    const mapped = intoSchoolYear("2028-01-12");
    expect(mapped.shift).toBe(364);
    expect(mapped.day).toBe("2027-01-13");
    expect(new Date(`${mapped.day}T12:00:00Z`).getUTCDay()).toBe(3); // Wednesday
    expect(new Date("2028-01-12T12:00:00Z").getUTCDay()).toBe(3); // Wednesday
  });
});
