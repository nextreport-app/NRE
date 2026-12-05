import { expect, it } from "vitest";
import {
  checkedAnalysisResponse,
  ComparisonChangedError,
} from "../analysis-response";
const source = "2026-12-05T12:00:00.000Z",
  range = { start: "2026-11-05", end: "2026-12-04" };
const expected = { kind: "placements" as const, checkedAt: source, range };
const response = {
  kind: "placements",
  sourceCheckedAt: source,
  periodA: { startIso: range.start, endIso: range.end },
  metrics: [],
  warnings: [],
  buckets: [],
  platforms: [],
};
it("accepts a complete response for exactly the requested comparison", () => {
  expect(checkedAnalysisResponse(response, expected)).toBe(response);
});
it("requires a refreshed comparison for a changed source or changed dates", () => {
  expect(() =>
    checkedAnalysisResponse(
      { ...response, sourceCheckedAt: "2026-12-05T12:05:00.000Z" },
      expected,
    ),
  ).toThrow(ComparisonChangedError);
  expect(() =>
    checkedAnalysisResponse(
      { ...response, periodA: { ...response.periodA, startIso: "2026-11-06" } },
      expected,
    ),
  ).toThrow(ComparisonChangedError);
});
it("does not mislabel incomplete data as an updated comparison or cache it as success", () => {
  for (const value of [
    null,
    {},
    { ...response, platforms: null },
    { ...response, metrics: null },
    { ...response, periodA: null },
    { ...response, kind: "trends" },
  ]) {
    expect(() => checkedAnalysisResponse(value, expected)).toThrow(
      "incomplete",
    );
    expect(() => checkedAnalysisResponse(value, expected)).not.toThrow(
      ComparisonChangedError,
    );
  }
});
