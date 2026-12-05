"use client";
import { useEffect, useState } from "react";
import type {
  CampaignPerformance,
  PerformanceFacts,
} from "@/lib/performance-monitor/facts";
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
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now()),
      start = setTimeout(tick, 0),
      timer = setInterval(tick, 60000);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
    };
  }, []);
  const usable =
    fresh &&
    (!checkedAt ||
      (now >= Date.parse(checkedAt) &&
        now - Date.parse(checkedAt) < 26 * 3600000));
  const summary = campaignSummary(facts, campaign, currency);
  return (
    <div className="mt-4 border-t border-dash-border pt-4 text-sm leading-relaxed">
      <h5 className="font-semibold text-dash-ink">Campaign summary</h5>
      <p className="mt-1 text-dash-ink-secondary">{summary.text}</p>
      {!usable ? (
        <p className="mt-2 text-dash-ink-secondary">
          Saved figures. Refresh to review improvement suggestions.
        </p>
      ) : summary.strategy ? (
        <div className="mt-3 border-l-2 border-blue-500 pl-3">
          <p className="font-semibold text-dash-ink">Improvement to test</p>
          <p className="mt-1 text-dash-ink-secondary">{summary.strategy}</p>
        </div>
      ) : summary.guidance ? (
        <p className="mt-2 text-dash-ink-secondary">{summary.guidance}</p>
      ) : null}
    </div>
  );
}
