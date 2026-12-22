"use client";

import {
  AGENCY_CLIENT_LIMIT,
  PROFESSIONAL_CLIENT_LIMIT,
  AGENCY_PLUS_CLIENT_LIMIT,
  getPlanDisplayName,
} from "@/lib/plan-labels";
import { useSiteCopy } from "@/hooks/use-site-copy";

export function PricingComparisonTable() {
  const { home } = useSiteCopy();
  const copy = home.pricingComparison;
  const rows = [
    [
      copy.clientWorkspaces,
      `Up to ${AGENCY_CLIENT_LIMIT} brands`,
      `Up to ${PROFESSIONAL_CLIENT_LIMIT} brands`,
      `Up to ${AGENCY_PLUS_CLIENT_LIMIT} brands`,
    ],
    [
      copy.reportGeneration,
      ...Array(3).fill("Unlimited, with fair-use safeguards"),
    ],
    [copy.metaReporting, ...Array(3).fill(copy.included)],
    ["Meta performance overview & budget warnings", ...Array(3).fill(copy.included)],
    ["Google Ads and TikTok Ads reporting", ...Array(3).fill("Coming soon")],
    ["Reporting Desk & recurring client routines", ...Array(3).fill(copy.included)],
    ["Scheduled Meta drafts & review inbox", ...Array(3).fill(copy.included)],
    ["Client email delivery & saved recipients", ...Array(3).fill(copy.included)],
    ["Preserved report copies", ...Array(3).fill("Within your retention period")],
    ["Compass: evidence-backed performance answers", ...Array(3).fill("Included · Beta")],
    ["Daily Compass email briefings", ...Array(3).fill("Optional · owner only")],
    ["GA4 & Search Console dashboards", ...Array(3).fill(copy.included)],
    ["Facebook & Instagram Social Stats", ...Array(3).fill(copy.included)],
    ["Content Coach: drafts & saved experiments", ...Array(3).fill("Included · Beta")],
    ["Coach metric capture & optional owner reminders", ...Array(3).fill("Included · Beta")],
    ["Compatible agency template upload", ...Array(3).fill("Beta")],
    [copy.whiteLabel, ...Array(3).fill(copy.included)],
    [
      copy.support,
      copy.emailSupport,
      copy.prioritySupport,
      copy.prioritySupport,
    ],
  ];
  return (
    <div className="nre-plan-comparison mt-16">
      <p className="nre-comparison-hint">Scroll to compare all plans <span aria-hidden="true">→</span></p>
      <div className="nre-comparison-scroll" role="region" aria-label="Plan comparison" tabIndex={0}>
        <table className="nre-comparison-table">
          <colgroup><col className="nre-comparison-feature-col" /><col /><col /><col /></colgroup>
          <thead>
            <tr>
              {[
                copy.featureColumn,
                getPlanDisplayName("starter"),
                getPlanDisplayName("professional"),
                getPlanDisplayName("agency_plus"),
              ].map((label) => <th key={label} scope="col">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, ...values]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {values.map((value, index) => (
                  <td key={index}>
                    {value === copy.included ? (
                      <span className="nre-comparison-included">
                        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="10" fill="currentColor" opacity=".1" /><path d="m6 10 2.5 2.5L14 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        <span>{value}</span>
                      </span>
                    ) : value === "Beta" ? (
                      <span className="nre-comparison-beta">{value}</span>
                    ) : <span>{value}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
