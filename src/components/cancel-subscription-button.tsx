"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function CancelSubscriptionButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCancel() {
    if (!confirm("Stop automatic renewal now? Your access continues until the end of your paid period.")) return;

    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/billing/cancel", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not cancel your subscription. Please try again.");
        setLoading(false);
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleCancel}
        disabled={loading}
        className="rounded-md border border-dash-border px-5 py-2.5 text-[14px] font-semibold text-dash-error hover:bg-dash-bg disabled:opacity-60"
      >
        {loading ? "Cancelling…" : "Stop auto-renewal"}
      </button>
      {error && <p className="mt-2 text-[13px] text-dash-error">{error}</p>}
    </div>
  );
}
