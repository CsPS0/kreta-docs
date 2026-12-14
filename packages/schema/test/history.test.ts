import { describe, expect, test } from "bun:test";
import { checkDataset, type HistoryEvent } from "../src/index.ts";
import { app, dataset, source } from "./helpers.ts";

const TODAY = "2026-03-15";
const event = (over: Partial<HistoryEvent> = {}): HistoryEvent => ({
  date: "2020", kind: "app", title: "T", text: "x",
  sources: [{ title: "S", url: "https://example.invalid/a", readOn: "2026-03-01" }], ...over,
});
const check = (...history: HistoryEvent[]) => checkDataset(dataset({
  apps: [app("folio", "folio")],
  sources: [{ ...source("old-docs", "x"), url: "https://github.com/Someone/Old-Docs/tree/main/api" }],
  history,
}), TODAY);
const messages = (...history: HistoryEvent[]) => check(...history).map((p) => p.message);
const readOn = (value: string) => event({ sources: [{ title: "S", url: "https://example.invalid/a", readOn: value }] });

describe("history", () => {
  test("sound entries have no problems", () =>
    expect(check(event({ apps: ["folio"], note: "n" }), event({ date: "2024-02-29" }))).toEqual([]));

  test("a problem names the file, the place and the entry", () =>
    expect(check(event(), event({ title: "Cím", apps: ["foolio"] }))).toEqual([
      { file: "history.yaml", message: 'history[1] "Cím": unknown app "foolio"' },
    ]));

  test("a documentation project may be named by its repository, as in repos.yaml", () => {
    expect(check(event({ apps: ["old-docs"] }))).toEqual([]);
    expect(messages(event({ apps: ["old-doc"] }))).toHaveLength(1);
    expect(messages(event({ apps: ["someone"] }))).toHaveLength(1);
  });

  test.each(["2023-02-30", "2023-13", "2023-00", "2023-1", "20230101", "2023-01-01T10:00", "", "tavaly"])(
    "%p is not a date", (date) => {
      expect(messages(event({ date }))).toEqual([expect.stringContaining(`"${date}" is not a date`)]);
      expect(messages(readOn(date))).toEqual([expect.stringContaining(`"${date}" is not a`)]);
    });

  test("the day a source was read is a whole date", () =>
    expect(messages(readOn("2026-03"))).toEqual([expect.stringContaining('readOn "2026-03" is not a whole date')]));

  test("nothing happened in the future", () => {
    for (const date of ["2026", "2026-03", TODAY]) expect(check(event({ date }))).toEqual([]);
    for (const date of ["2027", "2026-04", "2026-03-16"])
      expect(messages(event({ date }))).toEqual([expect.stringContaining("in the future")]);
    expect(messages(readOn("2026-03-16"))).toEqual([expect.stringContaining("in the future")]);
  });

  test("links are https", () => {
    for (const url of ["http://example.invalid/", "javascript:alert(1)", "example.invalid", "https://"])
      expect(messages(event({ sources: [{ title: "S", url, readOn: TODAY }] }))).toEqual([expect.stringContaining("https")]);
  });

  test("is in order: a year before its months, a month before its days", () => {
    const dates = (...all: string[]) => messages(...all.map((date) => event({ date })));
    expect(dates("2019", "2019-01", "2019-01-01", "2019-01-01", "2019-02", "2020")).toEqual([]);
    expect(dates("2019-01", "2019")).toEqual([expect.stringContaining("after")]);
    expect(dates("2019-01-01", "2019-01")).toEqual([expect.stringContaining("after")]);
  });

  test("one wrong date is one problem, not one at every later entry", () => {
    const dates = (...all: string[]) => messages(...all.map((date) => event({ date })));
    expect(dates("2019", "2030", "2020", "2021")).toEqual([expect.stringContaining("2030 is in the future")]);
    expect(dates("2018", "2025", "2019", "2020", "2021")).toEqual([expect.stringContaining("2019 stands after 2025")]);
    expect(dates("2018", "2019", "2015", "2020", "2021")).toEqual([expect.stringContaining("2015 stands after 2019")]);
  });

  test("needs words, and no emoji", () => {
    expect(messages(event({ title: " " }))).toEqual([expect.stringContaining("title is empty")]);
    expect(messages(event({ text: "" }))).toEqual([expect.stringContaining("text is empty")]);
    expect(messages(event({ note: "" }))).toEqual([expect.stringContaining("note is empty")]);
    expect(check(event({ text: "ok ✅" }))).toEqual([{ file: "history.yaml", message: expect.stringContaining("emoji") }]);
  });
});
