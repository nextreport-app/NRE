import { z } from "zod";
import { getCalendarDateInTimezone } from "./nre/dates";
import type { budgetWindow } from "./budget-monitor-facts";
export interface MetaBudgetEntity {
  id: string;
  name: string;
  campaign_id?: string;
  effective_status: string;
  daily_budget?: string;
  lifetime_budget?: string;
  start_time?: string;
  stop_time?: string;
  end_time?: string;
}
export interface MetaBudgetSettings {
  campaigns: MetaBudgetEntity[];
  adsets: MetaBudgetEntity[];
}
export interface MetaBudgetPlan {
  version: 1;
  month: string;
  observedFrom: string;
  baselineSpend: number;
  stableBaselineSpend: number;
  target: number | null;
  allocations: Record<string, number>;
  observedDays: string[];
  signature: string;
  stableSince: string;
  daily: number;
  lifetime: number;
  rows: Array<{
    id: string;
    name: string;
    level: "campaign" | "adset";
    daily: number;
    lifetime: number;
  }>;
  warnings: string[];
  alertReady: boolean;
  forwardReady?: boolean;
}
const round = (n: number) => Math.round(n * 100) / 100;
function amount(raw: string | undefined, currency: string) {
  if (raw === undefined) return 0;
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)))
    throw Error("Meta returned an invalid budget amount.");
  const digits = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions().maximumFractionDigits;
  if (digits !== 0 && digits !== 2)
    throw Error(
      "Automatic budgets are not supported for this currency. Use an approved target.",
    );
  return Number(raw) / 10 ** digits;
}
function dayAt(raw: string | undefined, timezone: string) {
  if (!raw) return null;
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime()))
    throw Error("Meta returned an invalid budget schedule.");
  const d = getCalendarDateInTimezone(date, timezone);
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}
/** Only observed days are frozen; unobserved history is never reconstructed from today's settings. */
export function buildMetaBudgetPlan(
  settings: MetaBudgetSettings,
  currency: string,
  timezone: string,
  window: ReturnType<typeof budgetWindow>,
  baselineSpend: number,
  previous?: MetaBudgetPlan,
): MetaBudgetPlan {
  const warnings: string[] = [],
    rows: MetaBudgetPlan["rows"] = [],
    amounts: Record<string, number> = {};
  const campaigns = new Map(settings.campaigns.map((c) => [c.id, c]));
  if (
    campaigns.size !== settings.campaigns.length ||
    new Set(settings.adsets.map((a) => a.id)).size !== settings.adsets.length
  )
    throw Error("Duplicate Meta budget entities.");
  const selected: Array<{
    entity: MetaBudgetEntity;
    parent?: MetaBudgetEntity;
    level: "campaign" | "adset";
  }> = [];
  for (const c of settings.campaigns) {
    if (c.effective_status !== "ACTIVE") continue;
    if (
      amount(c.daily_budget, currency) > 0 ||
      amount(c.lifetime_budget, currency) > 0
    )
      selected.push({ entity: c, level: "campaign" });
  }
  for (const a of settings.adsets) {
    const c = campaigns.get(a.campaign_id ?? "");
    if (!c) throw Error("Meta returned an ad set without its campaign.");
    if (c.effective_status !== "ACTIVE" || a.effective_status !== "ACTIVE")
      continue;
    if (
      amount(c.daily_budget, currency) > 0 ||
      amount(c.lifetime_budget, currency) > 0
    )
      continue;
    selected.push({ entity: a, parent: c, level: "adset" });
  }
  for (let n = Number(window.today.slice(-2)); n <= window.days; n++)
    amounts[`${window.month}-${String(n).padStart(2, "0")}`] = 0;
  let lifetime = 0,
    daily = 0;
  for (const { entity: e, parent, level } of selected) {
    const d = amount(e.daily_budget, currency),
      l = amount(e.lifetime_budget, currency);
    if (d && l)
      throw Error("Meta returned conflicting daily and lifetime budgets.");
    if (!d && !l) {
      warnings.push(`No confirmed budget for ${e.name}.`);
      continue;
    }
    const starts = [
      dayAt(e.start_time, timezone),
      dayAt(parent?.start_time, timezone),
    ].filter((x): x is string => !!x);
    const ends = [
      dayAt(e.end_time ?? e.stop_time, timezone),
      dayAt(parent?.stop_time, timezone),
    ].filter((x): x is string => !!x);
    if (
      starts.some(
        (s) => s > `${window.month}-${String(window.days).padStart(2, "0")}`,
      ) ||
      ends.some((s) => s < window.today)
    )
      continue;
    rows.push({ id: e.id, name: e.name, level, daily: d, lifetime: l });
    lifetime += l;
    if (l) {
      warnings.push(
        "Lifetime budgets are shown separately; their monthly allocation cannot be inferred.",
      );
      continue;
    }
    for (const day of Object.keys(amounts))
      if (starts.every((s) => day >= s) && ends.every((s) => day <= s))
        amounts[day] += d;
    if (
      starts.every((s) => window.today >= s) &&
      ends.every((s) => window.today <= s)
    )
      daily += d;
  }
  const signature = JSON.stringify(
    selected
      .map(({ entity, parent, level }) => ({ entity, parent, level }))
      .sort((a, b) => a.entity.id.localeCompare(b.entity.id)),
  );
  const forwardReady = warnings.length === 0;
  const prior = previous?.month === window.month ? previous : undefined;
  const allocations = {
    ...(prior?.allocations ?? {}),
    ...Object.fromEntries(
      Object.entries(amounts).map(([k, v]) => [k, round(v)]),
    ),
  };
  const observedDays = [
    ...new Set([...(prior?.observedDays ?? []), window.today]),
  ].sort();
  const stableSince =
    prior?.signature === signature ? prior.stableSince : window.today;
  const baseline = prior?.baselineSpend ?? baselineSpend;
  const observedFrom = prior?.observedFrom ?? window.today;
  const complete =
    Object.keys(allocations).length ===
      window.days - Number(observedFrom.slice(-2)) + 1 &&
    Array.from(
      {
        length:
          Number(window.today.slice(-2)) - Number(observedFrom.slice(-2)) + 1,
      },
      (_, i) =>
        `${window.month}-${String(Number(observedFrom.slice(-2)) + i).padStart(2, "0")}`,
    ).every((day) => observedDays.includes(day));
  if (!complete)
    warnings.push(
      "Monitoring missed calendar days; automatic alerts are paused until a complete new-month plan is available.",
    );
  const elapsed =
    Number(window.today.slice(-2)) - Number(stableSince.slice(-2));
  const recent = [0, 1, 2].every((n) =>
    observedDays.includes(
      `${window.month}-${String(Number(window.today.slice(-2)) - n).padStart(2, "0")}`,
    ),
  );
  return {
    version: 1,
    month: window.month,
    observedFrom,
    baselineSpend: baseline,
    stableBaselineSpend:
      prior?.signature === signature
        ? prior.stableBaselineSpend
        : baselineSpend,
    target: warnings.length
      ? null
      : round(baseline + Object.values(allocations).reduce((a, b) => a + b, 0)),
    allocations,
    observedDays,
    signature,
    stableSince,
    daily: round(daily),
    lifetime: round(lifetime),
    rows,
    warnings: [...new Set(warnings)],
    alertReady: !warnings.length && elapsed >= 3 && recent,
    forwardReady,
  };
}

const finite = z.number().finite().nonnegative();
export const metaBudgetPlanSchema = z
  .object({
    version: z.literal(1),
    forwardReady: z.boolean().optional(),
    month: z.string().regex(/^\d{4}-\d{2}$/),
    observedFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    baselineSpend: finite,
    stableBaselineSpend: finite,
    target: finite.nullable(),
    allocations: z.record(z.string(), finite),
    observedDays: z.array(z.string()).max(31),
    signature: z.string(),
    stableSince: z.string(),
    daily: finite,
    lifetime: finite,
    rows: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        level: z.enum(["campaign", "adset"]),
        daily: finite,
        lifetime: finite,
      }),
    ),
    warnings: z.array(z.string()),
    alertReady: z.boolean(),
  })
  .superRefine((p, ctx) => {
    if (
      !p.observedFrom.startsWith(p.month) ||
      !p.stableSince.startsWith(p.month) ||
      p.observedDays.some((d) => !d.startsWith(p.month)) ||
      Object.keys(p.allocations).some((d) => !d.startsWith(p.month)) ||
      p.stableSince < p.observedFrom ||
      (p.target !== null &&
        Math.abs(
          p.target -
            (p.baselineSpend +
              Object.values(p.allocations).reduce((a, b) => a + b, 0)),
        ) > 0.011)
    )
      ctx.addIssue({ code: "custom", message: "Invalid budget history" });
  });

/** Apply measured delivery to scheduled remaining allocations, never to days before monitoring. */
export function projectMetaBudgetSpend(
  plan: MetaBudgetPlan,
  completedSpend: number | null,
  spent: number,
  window: ReturnType<typeof budgetWindow>,
): number | null {
  const observed = Object.entries(plan.allocations).filter(
    ([day]) => day >= plan.stableSince && day < window.today,
  );
  const expected = observed.reduce((sum, [, amount]) => sum + amount, 0);
  if (
    completedSpend === null ||
    observed.filter(([, amount]) => amount > 0).length < 3 ||
    expected <= 0
  )
    return null;
  const future = Object.entries(plan.allocations)
    .filter(([day]) => day >= window.today)
    .reduce((sum, [, amount]) => sum + amount, 0);
  return Math.max(
    spent,
    completedSpend +
      (Math.max(0, completedSpend - plan.stableBaselineSpend) / expected) *
        future,
  );
}

/** Only forecast future allocation from current settings; past spend always comes from Meta insights. */
export function projectApprovedBudget(
  plan: MetaBudgetPlan | undefined,
  spent: number,
  completedSpend: number | null,
  window: ReturnType<typeof budgetWindow>,
) {
  const baseline = completedSpend ?? (window.completedDays === 0 ? 0 : null);
  if (!plan?.forwardReady || plan.month !== window.month || baseline === null)
    return null;
  const days = Array.from(
    { length: window.days - window.completedDays },
    (_, i) =>
      `${window.month}-${String(window.completedDays + i + 1).padStart(2, "0")}`,
  );
  if (
    days.some(
      (day) =>
        !Number.isFinite(plan.allocations[day]) || plan.allocations[day] < 0,
    )
  )
    return null;
  const todayActual = Math.max(0, spent - baseline),
    todayPlan = plan.allocations[window.today];
  return Math.max(
    spent,
    Math.round(
      (baseline +
        Math.max(todayActual, todayPlan) +
        days.slice(1).reduce((sum, day) => sum + plan.allocations[day], 0)) *
        100,
    ) / 100,
  );
}
