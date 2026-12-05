import type { MetaAnalysisKind } from "../meta-api";
import type { AnalysisResponse } from "./analysis";
import type { InsightDateRange } from "./insight-periods";
export class ComparisonChangedError extends Error {}
/** Never accept section data for a different source revision or selected dates. */
export function checkedAnalysisResponse(
  value: unknown,
  expected: {
    kind: MetaAnalysisKind;
    checkedAt: string | undefined;
    range?: InsightDateRange;
  },
): AnalysisResponse {
  const incomplete = () =>
    new Error("This analysis response was incomplete. Retry this section.");
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw incomplete();
  const data = value as Record<string, unknown>;
  if (
    data.kind !== expected.kind ||
    typeof data.sourceCheckedAt !== "string" ||
    !Array.isArray(data.metrics) ||
    !Array.isArray(data.warnings) ||
    (expected.kind === "trends" &&
      (!Array.isArray(data.current) || !Array.isArray(data.previous))) ||
    (expected.kind === "placements" &&
      (!Array.isArray(data.buckets) || !Array.isArray(data.platforms))) ||
    (expected.kind === "creatives" && !Array.isArray(data.creatives))
  )
    throw incomplete();
  const period =
    data.periodA && typeof data.periodA === "object"
      ? (data.periodA as Record<string, unknown>)
      : null;
  if (
    !period ||
    typeof period.startIso !== "string" ||
    typeof period.endIso !== "string"
  )
    throw incomplete();
  if (
    data.sourceCheckedAt !== expected.checkedAt ||
    (expected.range &&
      (period?.startIso !== expected.range.start ||
        period?.endIso !== expected.range.end))
  )
    throw new ComparisonChangedError(
      "The dashboard comparison was updated. Refresh it and retry this section.",
    );
  return value as AnalysisResponse;
}
