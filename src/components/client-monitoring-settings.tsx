"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SettingsSectionIcon } from "./settings-section-icon";
import { MetaBudgetPanel } from "./meta-budget-panel";

export function ClientMonitoringSettings({
  clientId,
  performanceEnabled,
  emailEnabled,
  revision,
}: {
  clientId: string;
  performanceEnabled: boolean;
  emailEnabled: boolean;
  revision?: string;
}) {
  const router = useRouter();
  const [emails, setEmails] = useState(emailEnabled);
  const [busy, setBusy] = useState(false);
  const [budgetBusy, setBudgetBusy] = useState(false);
  const [error, setError] = useState("");
  async function saveEmails(checked: boolean) {
    const previous = emails;
    setEmails(checked);
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/clients/${encodeURIComponent(clientId)}/performance-monitor`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "settings",
            enabled: performanceEnabled,
            emailEnabled: checked,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Could not save email preferences.");
      setEmails(checked);
      router.refresh();
    } catch (e) {
      setEmails(previous);
      setError(
        e instanceof Error ? e.message : "Could not save email preferences.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <section
        id="monthly-budget"
        aria-label="Budget settings"
        className="scroll-mt-24"
      >
        <MetaBudgetPanel
          clientId={clientId}
          revision={revision}
          disabled={busy}
          onActivity={setBudgetBusy}
          onUpdated={async () => {
            router.refresh();
          }}
        />
      </section>
      <section
        aria-labelledby="campaign-warning-settings"
        className="rounded-2xl border border-dash-border bg-dash-bg p-4 sm:p-5"
      >
        <h3
          id="campaign-warning-settings"
          className="flex items-center gap-3 text-lg font-semibold"
        >
          <SettingsSectionIcon kind="notifications" />
          Campaign performance alerts
        </h3>
        <p className="mt-1 text-sm text-dash-ink-secondary">
          Email me when Meta campaign performance needs attention.
        </p>
        <label className="mt-3 flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-dash-accent"
            checked={emails}
            disabled={busy || budgetBusy}
            onChange={(e) => void saveEmails(e.target.checked)}
          />
          Email campaign performance warnings
        </label>
        {error && (
          <p role="alert" className="mt-2 text-sm text-dash-error">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
