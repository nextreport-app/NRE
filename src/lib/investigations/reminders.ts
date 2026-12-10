import type { HeaderNotification } from "../header-notifications";
import { localDay, shiftDay, type SavedBaseline } from "./model";

/** Persistent in-app reminders: owner scope is enforced by the caller. */
export function investigationReminders(rows: {
  id: string; sourceKey: string; baselineJson: string;
  client: { id: string; accountName: string; metaAdAccountId: string | null };
}[], now = new Date()): HeaderNotification[] {
  return rows.flatMap((row) => {
    try {
      if (row.sourceKey !== row.client.metaAdAccountId?.replace(/^act_/, "")) return [];
      const b = JSON.parse(row.baselineJson) as SavedBaseline;
      if (b.reminderEnabled === false || !/^\d{4}-\d{2}-\d{2}$/.test(b.reviewPeriod.endIso)) return [];
      if (localDay(b.timezone, now) <= b.reviewPeriod.endIso) return [];
      return [{
        id: `investigation:${row.id}`, account: row.client.accountName,
        accountId: row.client.id, title: "Your change is ready to review",
        detail: `${b.decision.change} · Observe ${b.reviewPeriod.startIso} to ${b.reviewPeriod.endIso}. Load fresh results to compare with your starting figures.`,
        href: `/performance/meta-ads?client=${encodeURIComponent(row.client.id)}#journal-panel-${encodeURIComponent(row.client.id)}`,
        severity: "action" as const, updatedAt: `${shiftDay(b.reviewPeriod.endIso, 1)}T00:00:00Z`,
      }];
    } catch { return []; }
  });
}
