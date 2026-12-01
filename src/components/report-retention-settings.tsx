"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast";
import type { ReportRetentionDaysOption } from "@/lib/report-retention";

export function ReportRetentionSettings({
  initialRetentionDays,
  options,
  planLabel,
}: {
  initialRetentionDays: number;
  options: ReportRetentionDaysOption[];
  planLabel: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [retentionDays, setRetentionDays] = useState(
    String(initialRetentionDays),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportRetentionDays: Number(retentionDays) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok)
        throw Error(data.error || "Could not save report retention.");
      showToast("Report retention updated.");
      router.refresh();
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : "Could not save report retention. Please try again.";
      setError(message);
      showToast(message, "error");
    } finally {
      setLoading(false);
    }
  }

  const maxDays = options[options.length - 1] ?? 30;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-[13px] text-dash-ink-secondary">
        Reports and share links expire after this period. Download important
        reports or save them to Drive.
      </p>

      <div>
        <label
          htmlFor="report-retention-days"
          className="mb-1 block text-sm text-dash-ink-secondary"
        >
          Keep reports for
        </label>
        <select
          id="report-retention-days"
          value={retentionDays}
          onChange={(e) => setRetentionDays(e.target.value)}
          className="w-full max-w-xs rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-ink outline-none focus:border-dash-accent"
        >
          {options.map((days) => (
            <option key={days} value={days}>
              {days} days
            </option>
          ))}
        </select>
        <p className="mt-1 text-[12px] text-dash-ink-secondary">
          Your {planLabel} plan allows up to {maxDays} days. Expired reports are
          deleted daily.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-dash-error">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="rounded-md nre-account-primary bg-dash-accent px-4 py-2 text-sm font-medium hover:bg-dash-accent-hover disabled:opacity-60"
      >
        {loading ? "Saving…" : "Save retention"}
      </button>
    </form>
  );
}
