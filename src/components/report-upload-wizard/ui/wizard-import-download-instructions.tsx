"use client";
import {metaReportRequirement,type MetaReportSelection} from "@/lib/nre/meta-report-content/selection";

import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import type { Platform } from "@/lib/nre/google-columns";
import { getPlatformLabel } from "@/lib/nre/platform-labels";
import { wizardCsvRequirementForReportType } from "@/lib/nre/wizard-report-csv-requirement";
import { WIZARD_REPORT_TYPE_COPY } from "@/lib/nre/wizard-report-type-copy";
import { wizardExportGuidanceForReportType } from "@/lib/nre/wizard-report-export-guidance";
import { WizardMetaCsvImportTooltip } from "./wizard-meta-csv-export-help";
import { MetaAdsReportingLink } from "@/components/meta-ads-reporting-link";
import type { ReportTypeValue } from "../types";
import {
  importDownloadInstructionsCollapsedLocally,
  isReturningImportClient,
  rememberImportDownloadInstructionsCollapsed,
} from "../import-download-instructions-state";

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 011.06.02L10 10.94l3.71-3.71a.75.75 0 111.06 1.06l-4.24 4.25a.75.75 0 01-1.06 0L5.21 8.29a.75.75 0 01.02-1.08z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/** Shown on Import just above CSV upload / API sync — right before the user adds data. */
export function WizardImportDownloadInstructions({
  clientId,
  reportType,
  platform,
  clientTimezone,
  reportSelection,
}: {
  reportSelection?:MetaReportSelection|null;
  clientId: string;
  reportType: ReportTypeValue;
  platform: Platform;
  clientTimezone: string;
}) {
  const panelId = useId();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  const locallyCollapsed = importDownloadInstructionsCollapsedLocally(clientId);
  const [open, setOpen] = useState(false);
  const [resolved, setResolved] = useState(locallyCollapsed);

  const guidance = wizardExportGuidanceForReportType({
    reportType,
    platform,
    clientTimezone,
    now,
  });
  const platformLabel = getPlatformLabel(platform);

  const collapseAndRemember = useCallback(() => {
    rememberImportDownloadInstructionsCollapsed(clientId);
  }, [clientId]);

  useEffect(() => {
    if (importDownloadInstructionsCollapsedLocally(clientId)) {
      let cancelled = false;
      queueMicrotask(() => { if (!cancelled) { setOpen(false); setResolved(true); } });
      return () => { cancelled = true; };
    }

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/clients/${clientId}/wizard-generate-baseline`);
        if (!res.ok) {
          if (!cancelled) {
            setOpen(false);
            setResolved(true);
          }
          return;
        }
        const json = (await res.json()) as {
          baseline?: unknown;
          completedReportCount?: number;
        };
        if (cancelled) return;

        const returning = isReturningImportClient({
          baseline: json.baseline ?? null,
          completedReportCount:
            typeof json.completedReportCount === "number" ? json.completedReportCount : 0,
        });

        if (returning) {
          setOpen(false);
          collapseAndRemember();
        } else {
          setOpen(true);
        }
        setResolved(true);
      } catch {
        if (!cancelled) {
          setOpen(false);
          setResolved(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [clientId, collapseAndRemember]);

  function toggleOpen() {
    setOpen((prev) => {
      const next = !prev;
      if (!next) collapseAndRemember();
      return next;
    });
  }

  const showExpandedBody = open && resolved;

  return (
    <section className="text-sm leading-relaxed text-dash-ink-secondary" aria-labelledby="wizard-download-instructions-heading">
      <div className="rounded-lg border border-[#63b3ed]/30 nre-wizard-panel px-4 py-3">
        <div className="relative flex items-center gap-2">
        {!reportSelection && platform === "META" ? <WizardMetaCsvImportTooltip monthly={["MONTHLY", "HISTORICAL"].includes(reportType)} /> : null}
        <button
          type="button"
          id="wizard-download-instructions-heading"
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={showExpandedBody}
          aria-controls={panelId}
          onClick={toggleOpen}
        >
          <span className="flex min-w-0 flex-wrap items-center text-[14px] font-semibold text-dash-accent">
            CSV Download instructions
          </span>
          <ChevronDownIcon
            className={`h-4 w-4 shrink-0 text-dash-ink-secondary transition-transform ${showExpandedBody ? "rotate-180" : ""}`}
          />
        </button>
        </div>

        {showExpandedBody ? (
          <div id={panelId} className="mt-2 space-y-2">
            {platform === "META" ? (
              <p>
                <MetaAdsReportingLink variant="button">Meta Ads Reporting Section →</MetaAdsReportingLink>
              </p>
            ) : null}
            <p className="text-xs font-medium">Account calendar: {new Intl.DateTimeFormat("en-US", { timeZone: clientTimezone, month: "short", day: "numeric", year: "numeric" }).format(now)} · {clientTimezone}</p>
            <dl className="space-y-3">
              <div><dt className="font-semibold text-dash-accent">What is needed</dt><dd className="mt-1">{reportSelection ? metaReportRequirement(reportSelection) : reportType === "WEEKLY" && platform === "META" ? guidance.lines[0] : wizardCsvRequirementForReportType({ reportType, clientTimezone, now }).shortNote}</dd></div>
              <div><dt className="font-semibold text-dash-accent">What it produces</dt><dd className="mt-1">{reportSelection ? reportSelection.kind==="CREATIVE"?"Ad performance, rankings and available previews.":`Performance by ${reportSelection.dimension}.` : reportType === "WEEKLY" && platform === "META" ? guidance.lines[1] : WIZARD_REPORT_TYPE_COPY[reportType].cardOneLiner}</dd></div>
            </dl>
            {reportSelection&&<p className="text-xs">Include Amount spent, Impressions, Results, Result type and Clicks (all). Use the selected dates and breakdown; keep the same account, currency and timezone.</p>}
            <p className="pt-1">
              <Link
                href={platform === "META" ? "/help/download#video-walkthrough" : "/help/download"}
                target="_blank"
                rel="noopener noreferrer"
                className="text-dash-accent hover:underline"
              >
                {platform === "META"
                  ? "How to download your Meta Ads CSV (Watch video)"
                  : `How to download your ${platformLabel} CSV`}
              </Link>
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
