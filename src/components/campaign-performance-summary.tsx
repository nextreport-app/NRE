"use client";
import type {
  CampaignPerformance,
  PerformanceFacts,
} from "@/lib/performance-monitor/facts";
import {performanceIsRecent} from "./performance-update-control";
import { campaignSummary } from "@/lib/performance-decisions/campaign-summary";
export function CampaignPerformanceSummary({
  facts,
  campaign,
  currency,
  fresh,
  checkedAt,
}: {
  facts: PerformanceFacts;
  campaign: CampaignPerformance;
  currency: string;
  fresh: boolean;
  checkedAt?: string;
}) {
  const usable=fresh&&(!checkedAt||performanceIsRecent(checkedAt));
  const summary = campaignSummary(facts, campaign, currency);
  return (
    <div className="mt-4 border-t border-dash-border pt-4 text-sm leading-relaxed">
      <h5 className="font-semibold text-dash-ink">Campaign summary</h5>
      <p className="mt-1 text-dash-ink-secondary">{summary.text}</p>
      {!usable && (
        <p className="mt-2 text-dash-ink-secondary">
          These are saved figures. Update before making decisions.
        </p>
      )}
    </div>
  );
}
