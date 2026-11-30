"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function AdminSupportAction({
  id,
  status,
  updatedAt,
}: {
  id: string;
  status: string;
  updatedAt: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function update() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/support/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: status === "OPEN" ? "CLOSED" : "OPEN",
          expectedVersion: updatedAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? "Could not update ticket.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update ticket.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 space-y-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => void update()}
        className="nre-account-primary inline-flex min-h-11 items-center justify-center rounded-lg bg-dash-accent px-4 py-2 font-semibold text-white disabled:opacity-50"
      >
        {busy
          ? "Saving…"
          : status === "OPEN"
            ? "Close ticket"
            : "Reopen ticket"}
      </button>
      <p className="text-xs text-dash-ink-muted">
        Updates the ticket status. Reply to the customer by email; closing does
        not send a message.
      </p>
      {error && (
        <p role="alert" className="text-sm text-dash-error">
          {error}
        </p>
      )}
    </div>
  );
}
