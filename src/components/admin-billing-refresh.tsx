"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshIcon } from "./refresh-icon";
export function AdminBillingRefresh() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => router.refresh())}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-dash-border bg-dash-card px-4 py-2 text-sm font-semibold text-dash-accent disabled:opacity-50"
    >
      <RefreshIcon spinning={pending} />
      {pending ? "Refreshing…" : "Refresh payments"}
    </button>
  );
}
