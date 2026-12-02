"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MetaBudgetPanel } from "./meta-budget-panel";

export function ClientMonitoringSettings({ clientId, performanceEnabled, emailEnabled }: { clientId: string; performanceEnabled: boolean; emailEnabled: boolean }) {
  const router = useRouter();
  const [emails, setEmails] = useState(emailEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function saveEmails(checked: boolean) {
    const previous = emails;
    setEmails(checked); setBusy(true); setError("");
    try {
      const response = await fetch(`/api/clients/${encodeURIComponent(clientId)}/performance-monitor`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "settings", enabled: performanceEnabled, emailEnabled: checked }) });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Could not save email preferences.");
      setEmails(checked); router.refresh();
    } catch (e) { setEmails(previous); setError(e instanceof Error ? e.message : "Could not save email preferences."); }
    finally { setBusy(false); }
  }
  return <section aria-label="Budget and alert settings" className="space-y-4">
    <MetaBudgetPanel clientId={clientId} editBudget={false} disabled={busy} onUpdated={async () => { router.refresh(); }}/>
    <div className="rounded-xl border border-dash-border bg-dash-card p-5">
      <h3 className="font-semibold">Performance email alerts</h3>
      <p className="mt-2 text-sm text-dash-ink-secondary">Critical alerts are emailed automatically while performance monitoring is enabled. Review warnings are optional.</p>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={emails} disabled={busy} onChange={e => void saveEmails(e.target.checked)}/>Also email me about review warnings</label>
      {error && <p role="alert" className="mt-2 text-sm text-dash-error">{error}</p>}
    </div>
  </section>;
}
