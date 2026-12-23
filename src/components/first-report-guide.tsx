"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { reportingStartSteps, type ReportingStartClient } from "@/lib/reporting-start";

export function FirstReportGuide({ client }: { client: ReportingStartClient }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState("");
  const steps = reportingStartSteps(client);
  if (hidden || steps.every(step => step.done)) return null;

  async function dismiss() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetchWithTimeout("/api/account/onboarding", { method: "POST" });
      if (!response.ok) throw new Error("Could not hide this guide. Try again.");
      setHidden(true);
      router.refresh();
    } catch (error) {
      setError(requestErrorMessage(error, "Could not hide this guide. Try again."));
    } finally { setBusy(false); }
  }

  return <section aria-label="Reporting setup" className="mb-6 min-w-0 rounded-2xl border border-dash-accent/25 bg-dash-accent/5 p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold text-dash-ink">{client.report ? "Keep your reporting moving" : "Your first client report"}</h2><p className="mt-1 break-words text-sm text-dash-ink-secondary">{client.name} · {steps.filter(step => step.done).length} of 3 steps complete</p></div>
      <button type="button" disabled={busy} onClick={() => void dismiss()} className="min-h-11 rounded-lg px-3 text-sm text-dash-ink-secondary hover:bg-dash-card disabled:opacity-50">{busy ? "Hiding…" : "Hide guide"}</button>
    </div>
    <ol className="mt-4 grid min-w-0 gap-3 md:grid-cols-3">
      {steps.map((step, index) => <li key={step.title} className="min-w-0 rounded-xl border border-dash-border bg-dash-card p-4">
        <h3 className="text-sm font-semibold text-dash-ink"><span className={step.done ? "text-dash-success" : "text-dash-accent"} aria-hidden="true">{step.done ? "✓" : `${index + 1}.`}</span> {step.title}{step.done && <span className="sr-only"> — complete</span>}</h3>
        <p className="mt-2 text-sm leading-relaxed text-dash-ink-secondary">{step.detail}</p>
        {step.href && !step.done ? <Link className="nre-report-action-secondary mt-3" href={step.href}>{step.action} →</Link> : !step.done && <p className="mt-3 text-xs text-dash-ink-secondary">Available after generation</p>}
        {"alternative" in step && step.alternative && !step.done && <Link href={step.alternative} className="mt-3 block py-2 text-sm font-medium text-dash-accent hover:underline">Automate future drafts →</Link>}
      </li>)}
    </ol>
    {client.report && !steps[1].done && <p className="mt-3 text-xs leading-relaxed text-dash-ink-secondary">Shared outside NextReport? Mark it sent in Report Desk. Copying a link alone does not record a send.</p>}
    {error && <p role="alert" className="mt-3 text-sm text-dash-error">{error}</p>}
  </section>;
}
