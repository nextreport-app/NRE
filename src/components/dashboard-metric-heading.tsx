"use client";

import { useId } from "react";

const definitions: Record<string, string> = {
  purchase_value:
    "Purchase value attributed to your ads by Meta. This is not independently verified cash collected.",
  landing_page_views:
    "Times a person reached and loaded your landing page after clicking an ad, as reported by Meta.",
  spend:
    "Amount spent on Meta ads during the selected period. Higher spend alone does not mean better performance.",
  impressions:
    "Number of times ads were displayed. One person can see an ad more than once.",
  reach:
    "Estimated number of people who saw your ads. Reach is not additive across campaigns.",
  link_clicks:
    "Clicks on links in your ads, including destinations on or off Meta.",
  cpc_link:
    "Ad spend divided by link clicks. A lower cost can mean more efficient traffic, but does not measure lead quality.",
  cpm: "Ad spend per 1,000 impressions.",
  ctr: "Link clicks as a percentage of ad impressions.",
  frequency: "Average number of times each reached person saw your ads.",
  results:
    "Results reported for this campaign’s selected outcome. Different campaign outcomes should not be compared as equivalent results.",
  cpr: "Ad spend divided by the campaign’s reported results. Compare campaigns with the same result type.",
  roas: "Meta-attributed purchase value divided by ad spend. This is not profit or independently verified revenue.",
  sessions:
    "Visits recorded by GA4 during the selected period. A person can have multiple sessions.",
  totalUsers: "Distinct users recorded by GA4 during the selected period.",
  activeUsers:
    "Users GA4 identifies as active, including users with engaged sessions.",
  newUsers:
    "Users who triggered their first visit or first open in GA4 during the selected period.",
  screenPageViews:
    "Page and screen views recorded by GA4. Repeat views are included.",
  engagedSessions:
    "Sessions lasting longer than GA4’s engagement threshold, recording a key event, or including at least two page or screen views.",
  engagementRate:
    "Engaged sessions as a percentage of all sessions recorded by GA4.",
  bounceRate:
    "Sessions that were not engaged, as a percentage of all sessions. Lower is generally better.",
  eventCount:
    "All events recorded by GA4, including repeat actions by the same person.",
  keyEvents:
    "Events marked as important in GA4. These are not necessarily leads, customers or sales.",
  sessionKeyEventRate:
    "Percentage of sessions in which at least one key event was recorded.",
  averageSessionDuration:
    "Average session duration reported by GA4 for the selected period.",
  "gsc:clicks":
    "Clicks from Google Web Search results to your website, reported by Search Console.",
  "gsc:impressions":
    "Times your website appeared in Google Web Search results, reported by Search Console.",
  "gsc:ctr":
    "Google Web Search clicks divided by impressions, shown as a percentage.",
  "gsc:position":
    "Average position of your topmost result in Google Web Search. A lower number means a higher ranking.",
};
export function metricDefinition(metric: string, label: string) {
  return (
    definitions[metric] ??
    definitions[metric.split(":")[0]] ??
    `${label} reported by the connected platform for the selected period. Availability and attribution follow that platform’s reporting rules.`
  );
}
export function DashboardMetricHeading({
  metric,
  label,
  description,
}: {
  metric: string;
  label: string;
  description?: string;
}) {
  const id = useId();
  const audience = /users|reach|audience/i.test(metric);
  const money = /spend|cost|cpr|cpc|cpm|roas|revenue/i.test(metric);
  const clicks = /click|ctr|events|results/i.test(metric);
  const text = description ?? metricDefinition(metric, label);
  return (
    <span className="nre-metric-heading block">
      <span className="mb-3 flex items-center justify-between gap-2">
        <span className="nre-social-metric-icon" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {money ? (
              <>
                <rect x="3" y="5" width="18" height="15" rx="3" />
                <path d="M3 9h18m-6 5h6" />
                <circle cx="16" cy="14" r=".5" />
              </>
            ) : audience ? (
              <>
                <circle cx="9" cy="8" r="3" />
                <path d="M3 21v-3a6 6 0 0 1 12 0v3m2-16a3 3 0 0 1 0 6m2 10v-3a6 6 0 0 0-2-4" />
              </>
            ) : clicks ? (
              <>
                <path d="m5 3 14 8-6 2-2 6-6-16Zm9 12 5 5" />
              </>
            ) : (
              <>
                <path d="M4 20V4m0 16h17M9 16v-5m5 5V7m5 9v-4" />
              </>
            )}
          </svg>
        </span>
        <span className="nre-metric-help">
          <button
            type="button"
            aria-label={`About ${label}`}
            aria-describedby={id}
            className="nre-metric-help-trigger"
          >
            ⓘ
          </button>
          <span id={id} role="tooltip" className="nre-metric-tooltip">
            {text}
          </span>
        </span>
      </span>
      <span className="text-sm font-medium text-dash-ink-secondary">
        {label}
      </span>
    </span>
  );
}
