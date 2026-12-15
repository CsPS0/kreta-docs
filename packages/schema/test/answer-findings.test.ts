import { describe, expect, test } from "bun:test";
import { answerFindings, checkAnswer, type Dataset, type FieldList } from "../src/index.ts";

const list = (name: string, fields: { name: string; type: string }[]): FieldList => ({ name, fields, sample: {} });
const ds = {
  fields: [
    list("Grade", [{ name: "Uid", type: "string" }, { name: "Value", type: "integer" }, { name: "Subject", type: "Subject?" }]),
    list("Subject", [{ name: "Name", type: "string" }]),
  ],
} as unknown as Dataset;

describe("answerFindings", () => {
  test("names missing, extra and wrong-type fields with their path and expected type", () => {
    const answer = [{ Uid: 5, Extra: "x", Subject: { Name: "a" } }, { Uid: "b", Value: 1, Subject: { Name: 3 } }];
    expect(answerFindings(answer, "Grade[]", ds)).toEqual([
      { path: "$[0].Extra", kind: "extra", field: "Extra" },
      { path: "$[0].Uid", kind: "type", expected: "string" },
      { path: "$[0].Value", kind: "missing", expected: "integer" },
      { path: "$[1].Subject.Name", kind: "type", expected: "string" },
    ]);
    expect(answerFindings({}, "Grade[]", ds)).toEqual([{ path: "$", kind: "type", expected: "Grade[]" }]);
    expect(answerFindings(null, "Grade", ds)).toEqual([{ path: "$", kind: "missing", expected: "Grade" }]);
    expect(answerFindings([], "Grade[]", ds)).toEqual([]);
  });

  test("checkAnswer keeps its messages", () => {
    const answer = [{ Uid: 5, Extra: "x", Subject: { Name: "a" } }];
    expect(checkAnswer(answer, "Grade[]", ds)).toEqual([
      '$[0].Extra: not a field of "Grade"',
      '$[0].Uid: expected a string for type "string"',
      '$[0].Value: missing, but type "integer" is not optional',
    ]);
    expect(checkAnswer({}, "Grade[]", ds)).toEqual(['$: expected a list for type "Grade[]"']);
    expect(checkAnswer(1, "Nope", ds)).toEqual(['unknown field list "Nope"']);
  });
});
