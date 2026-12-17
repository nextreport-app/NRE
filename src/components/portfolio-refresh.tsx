"use client";
import { PerformanceUpdateControl } from "./performance-update-control";
import { useEffect, useRef, useState } from "react";
import { refreshPortfolioCheck } from "@/lib/performance-monitor/refresh-check";
import { loadMetaOverview } from "@/lib/performance-monitor/dashboard-entry";
import type { OverviewRow } from "@/lib/agency-overview";
import {
  refreshableChecks,
  runDueChecks,
} from "@/lib/performance-monitor/refresh-queue";
export function PortfolioRefresh({
  clients,
  scopeId,
  disabled,
  onActivity,
  onComplete,
  compact = false,
  automaticOnly = false,
}: {
  compact?: boolean;
  automaticOnly?: boolean;
  clients: OverviewRow[];
  scopeId: string;
  disabled: boolean;
  onActivity: (busy: boolean) => void;
  onComplete: () => Promise<void>;
}) {
  const [running, setRunning] = useState(false),
    [reloadError, setReloadError] = useState("");
  const cancelled = useRef(false),
    mounted = useRef(true),
    active = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelled.current = true;
    };
  }, []);
  const attempts = useRef(new Map<string, number>());
  const latest = useRef({ clients, disabled, scopeId, onComplete, onActivity });
  useEffect(() => {
    latest.current = { clients, disabled, scopeId, onComplete, onActivity };
  });
  const refreshRef = useRef<(manual?: boolean) => Promise<void>>(
    async () => {},
  );
  useEffect(() => {
    refreshRef.current = refresh;
  });
  async function refresh(manual = false) {
    const { clients, disabled, scopeId, onComplete, onActivity } =
      latest.current;
    if (active.current || disabled) return;
    const jobs = refreshableChecks(
      clients,
      Date.now(),
      attempts.current,
      scopeId,
      manual,
    );
    if (!jobs.length && !manual) return;
    active.current = true;
    cancelled.current = false;
    setRunning(true);
    setReloadError("");
    onActivity(true);
    try {
      const outcome = await runDueChecks(
        jobs,
        async (job) => {
          attempts.current.set(`${job.id}:${job.kind}`, Date.now());
          await refreshPortfolioCheck(
            job,
            () => cancelled.current,
            loadMetaOverview,
          );
        },
        () => cancelled.current,
        () => {},
      );
      if (mounted.current) {
        if (outcome.failed.length)
          setReloadError(
            outcome.failed
              .map(({ job, error }) => `${job.name}: ${error}`)
              .join(" "),
          );
        try {
          await onComplete();
        } catch {
          setReloadError("Couldn’t reload data. Please try again.");
        }
      }
    } finally {
      active.current = false;
      if (mounted.current) {
        setRunning(false);
        onActivity(false);
      }
    }
  }
  return (
    <div className={compact ? "text-sm" : "mt-4 text-sm"}>
      {!automaticOnly && (
        <div className="flex flex-wrap items-center gap-3">
          <PerformanceUpdateControl
            busy={running}
            disabled={disabled}
            valid={
              !reloadError &&
              clients
                .filter((c) => c.linked)
                .every(
                  (c) =>
                    (!c.performanceEnabled || c.performanceFresh) &&
                    (!c.budgetEnabled || c.budgetFresh),
                )
            }
            checkedAt={
              clients
                .filter((c) => c.linked)
                .flatMap((c) => [
                  ...(c.performanceEnabled && c.performance?.checkedAt
                    ? [c.performance.checkedAt]
                    : []),
                  ...(c.budgetEnabled && c.budget?.checkedAt
                    ? [c.budget.checkedAt]
                    : []),
                ])
                .sort()[0]
            }
            onClick={() => void refresh(true)}
          />
          {running && (
            <button
              type="button"
              className="underline"
              onClick={() => {
                cancelled.current = true;
              }}
            >
              Cancel update
            </button>
          )}
        </div>
      )}
      {automaticOnly && running && (
        <p role="status">Updating performance automatically…</p>
      )}
      {reloadError && (
        <p role="alert" className="mt-2 text-amber-400">
          {reloadError}
        </p>
      )}
    </div>
  );
}
