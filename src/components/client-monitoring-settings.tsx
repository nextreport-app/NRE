"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MetaBudgetPanel } from "./meta-budget-panel";

export function ClientMonitoringSettings({ clientId, performanceEnabled, emailEnabled, revision }: { clientId: string; performanceEnabled: boolean; emailEnabled: boolean; revision?: string }) {
  const router = useRouter();
  const [emails, setEmails] = useState(emailEnabled);
  const [busy, setBusy] = useState(false);
  const [budgetBusy, setBudgetBusy] = useState(false);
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
  return <section id="monthly-budget" aria-label="Budget and alert settings" className="scroll-mt-24 space-y-4">
    <MetaBudgetPanel clientId={clientId} revision={revision} disabled={busy} onActivity={setBudgetBusy} onUpdated={async () => { router.refresh(); }} campaignAlerts={
      <div className="mt-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-dash-accent" checked={emails} disabled={busy || budgetBusy} onChange={e => void saveEmails(e.target.checked)}/>Email Meta campaign performance warnings</label>
        {error && <p role="alert" className="mt-2 text-sm text-dash-error">{error}</p>}
      </div>
    }/>
  </section>;
}
