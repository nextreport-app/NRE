import { packForResultLabel } from "../nre/packs";
import { campaignBrief } from "./portfolio";
import type { CampaignPerformance, PeriodMetrics } from "./facts";
export interface DashboardMetric {
  key: string;
  label: string;
  current: number | null | undefined;
  previous: number | null | undefined;
  unit?: "money" | "percent" | "multiple";
  comparable?: boolean;
}
const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\b(cpc|cpl|cpm|ctr|roas|lpv|api)\b/gi, (m) => m.toUpperCase());
export function deliveryMetrics(
  a: PeriodMetrics,
  b: PeriodMetrics,
): DashboardMetric[] {
  const row = (
    key: string,
    label: string,
    field: keyof PeriodMetrics,
    unit?: DashboardMetric["unit"],
  ): DashboardMetric => ({
    key,
    label,
    current: a[field],
    previous: b[field],
    unit,
  });
  return [
    row("spend", "Amount spent", "spend", "money"),
    row("impressions", "Impressions", "impressions"),
    row("reach", "Reach", "reach"),
    row("link_clicks", "Link clicks", "linkClicks"),
    row("cpc_link", "CPC (cost per link click)", "linkCpc", "money"),
    {
      key: "cpm",
      label: "CPM (per 1,000 impressions)",
      current: a.impressions > 0 ? (a.spend / a.impressions) * 1000 : null,
      previous: b.impressions > 0 ? (b.spend / b.impressions) * 1000 : null,
      unit: "money",
    },
    row("ctr", "CTR (all)", "ctr", "percent"),
    {key:"frequency",label:"Frequency",current:a.reach != null && a.reach > 0 ? a.impressions/a.reach : null,previous:b.reach != null && b.reach > 0 ? b.impressions/b.reach : null},
  ];
}
export function outcomeMetrics(c: CampaignPerformance): DashboardMetric[] {
  return [
    {
      key: "results",
      label: `Results · ${words(c.objective)}`,
      current: c.current.results,
      previous: c.previous.results,
      comparable: c.comparableResults,
    },
    {
      key: "cpr",
      label: words(c.costLabel),
      current: c.current.cpr,
      previous: c.previous.cpr,
      unit: "money",
      comparable: c.comparableResults,
    },
    ...(/purchase/i.test(c.objective)
      ? [
          {
            key: "roas",
            label: "Purchase ROAS",
            current: c.current.roas,
            previous: c.previous.roas,
            unit: "multiple" as const,
            comparable: c.comparableResults,
          },
          {
            key: "purchase_value",
            label: "Purchases conversion value",
            current: c.current.purchaseValue,
            previous: c.previous.purchaseValue,
            unit: "money" as const,
            comparable: c.comparableResults,
          },
        ]
      : []),
  ];
}
export function additionalMetrics(c: CampaignPerformance): DashboardMetric[] {
  const a = c.current,
    b = c.previous;
  const row = (
    key: string,
    label: string,
    field: keyof PeriodMetrics,
    unit?: DashboardMetric["unit"],
  ): DashboardMetric => ({
    key,
    label,
    current: a[field],
    previous: b[field],
    unit,
  });
  const metrics: DashboardMetric[] = [];
  if (!/landing page/i.test(c.objective))
    metrics.push(
      row("landing_page_views", "Landing page views", "landingPageViews"),
      row(
        "cost_per_landing_page_view",
        "Cost per landing page view",
        "landingPageCost",
        "money",
      ),
    );
  if (!/meta form/i.test(c.objective))
    metrics.push(
      row("leads", "Meta leads", "metaLeads"),
      row("cost_per_lead", "Cost per Meta lead", "metaLeadCost", "money"),
    );
  if (!/website leads/i.test(c.objective))
    metrics.push(
      row("website_leads", "Website leads", "websiteLeads"),
      row(
        "cost_per_website_lead",
        "Cost per website lead",
        "websiteLeadCost",
        "money",
      ),
    );
  if (!/purchase/i.test(c.objective))
    metrics.push(
      row("purchases", "Purchases", "purchases"),
      row("cost_per_purchase", "Cost per purchase", "purchaseCost", "money"),
    );
  if (!/add to cart/i.test(c.objective))
    metrics.push(row("conversions_add_to_cart", "Add to cart", "addToCart"));
  if (!/checkout/i.test(c.objective))
    metrics.push(
      row("conversions_checkout", "Initiate checkout", "initiateCheckout"),
    );
  return [
    ...metrics,
    row("clicks_all", "Clicks (all)", "clicks"),
    row("cpc_all", "CPC (all clicks)", "cpc", "money"),
  ];
}

/** Keep an issue visible even when a primary improvement coexists with a supporting warning. */
export function comparisonCampaignState(c: CampaignPerformance) {
  if (c.signals.some((s) => s.tone === "critical")) return "critical";
  if (c.signals.some((s) => s.tone === "warning")) return "review";
  return campaignBrief(c).state;
}

/** A campaign's result aliases are only duplicates when both period values match. */
export function campaignComparisonMetrics(
  c: CampaignPerformance,
): DashboardMetric[] {
  const primary = outcomeMetrics(c);
  const aliases: Record<string, string> = {
    "LINK CLICKS": "link_clicks",
    REACH: "reach",
    "LANDING PAGE VIEWS": "landing_page_views",
    "META FORM LEADS": "leads",
    "WEBSITE LEADS": "website_leads",
    PURCHASES: "purchases",
    "ADD TO CART": "conversions_add_to_cart",
    "INITIATE CHECKOUT": "conversions_checkout",
  };
  const resultKey = aliases[c.objective];
  const costKey =
    c.objective === "LINK CLICKS"
      ? "cpc_link"
      : resultKey
        ? `cost_per_${resultKey}`
        : undefined;
  const seen = new Set(primary.map((m) => m.key));
  const available = [
    ...primary,
    ...[
      ...deliveryMetrics(c.current, c.previous),
      ...additionalMetrics(c),
    ].filter((m) => {
      if (seen.has(m.key)) return false;
      const match =
        m.key === resultKey
          ? primary[0]
          : m.key === costKey
            ? primary[1]
            : null;
      if (
        match &&
        (m.current != null || m.previous != null) &&
        m.current === match.current &&
        m.previous === match.previous
      )
        return false;
      seen.add(m.key);
      return true;
    }),
  ];
  // Common delivery metrics remain visible for every objective; conversions are goal-scoped.
  const allowed = new Set(["spend", "results", "cpr", "reach", "impressions", "frequency", "link_clicks", "cpc_link", "cpm", "ctr"]);
  const pack = packForResultLabel(c.objective);
  if (pack?.id.startsWith("sales_")) {
    for (const key of ["purchases", "cost_per_purchase", "roas", "purchase_value", "conversions_add_to_cart", "conversions_checkout", "landing_page_views", "cost_per_landing_page_view"]) allowed.add(key);
  } else if (pack?.id.startsWith("traffic_") || ["leads_website", "leads_website_schedule", "leads_quote_requests"].includes(pack?.id ?? "")) {
    allowed.add("landing_page_views"); allowed.add("cost_per_landing_page_view");
  }
  return available.filter(metric => allowed.has(metric.key));
}

function outcomeComparable(c: CampaignPerformance) {
  const noDelivery = (period: PeriodMetrics) => period.spend === 0 && period.impressions === 0;
  return c.comparableResults || (c.objective !== "RESULTS" && (noDelivery(c.current) || noDelivery(c.previous)) && [c.current,c.previous].every(period => noDelivery(period) || period.results != null));
}

/** Goal-level counts stay separate, and costs use only that goal's campaign spend. */
export function accountHighlightMetrics(
  facts: import("./facts").PerformanceFacts,
): DashboardMetric[] {
  const cards: DashboardMetric[] = [
    deliveryMetrics(facts.current, facts.previous)[0],
  ];
  const groups = new Map<string, CampaignPerformance[]>();
  for (const c of facts.campaigns) {
    const key = `${c.objective}\0${c.costLabel}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const sum = (
    campaigns: CampaignPerformance[],
    period: "current" | "previous",
    field: keyof PeriodMetrics,
  ) =>
    campaigns.length && campaigns.every((c) => c[period][field] != null || (c[period].spend === 0 && c[period].impressions === 0))
      ? campaigns.reduce((n, c) => n + (c[period][field] ?? 0), 0)
      : null;
  for (const [key, group] of groups) {
    if (group.every(c => c.current.spend === 0)) continue;
    // Unique reach is not additive across campaigns: keep Reach goals individually labeled.
    const subgroups =
      group[0].objective === "REACH" ? group.map((c) => [c]) : [group];
    for (const members of subgroups) {
      const source = members[0],
        id = `${key}-${source.id ?? source.name}`;
      const result = (period: "current" | "previous") =>
        sum(members, period, "results");
      const cost = (period: "current" | "previous") => {
        const count = result(period);
        return count != null && count > 0
          ? (members.reduce((n, c) => n + c[period].spend, 0) / count) *
              (source.objective === "REACH" ||
              /1[,.]?000|1k|cpm/i.test(source.costLabel)
                ? 1000
                : 1)
          : null;
      };
      const costLabel =
        source.objective === "LINK CLICKS" &&
        members.every(
          (c) =>
            c.current.results != null &&
            c.previous.results != null &&
            c.current.results === c.current.linkClicks &&
            c.previous.results === c.previous.linkClicks,
        )
          ? "CPC (cost per link click)"
          : words(source.costLabel);
      const suffix =
        source.objective === "REACH" && group.length > 1
          ? ` · ${source.name}`
          : "";
      cards.push(
        {
          key: `results:${id}`,
          label: `Results · ${words(source.objective)}${suffix}`,
          current: result("current"),
          previous: result("previous"),
          comparable: members.every(outcomeComparable),
        },
        {
          key: `cpr:${id}`,
          label: `${costLabel}${suffix}`,
          current: cost("current"),
          previous: cost("previous"),
          unit: "money",
          comparable: members.every(outcomeComparable),
        },
      );
      if (/purchase/i.test(source.objective) && !facts.campaigns.every(c => /purchase/i.test(c.objective))) {
        const roas = (period: "current" | "previous") => { const value = sum(members, period, "purchaseValue"); const spend = members.reduce((n,c) => n+(c[period].roasSpend ?? c[period].spend),0); return value != null && spend > 0 ? value/spend : null; };
        cards.push({key:`roas:${id}`,label:"Purchase ROAS",current:roas("current"),previous:roas("previous"),unit:"multiple",comparable:members.every(outcomeComparable)});
      }
    }
  }
  if (facts.campaigns.length && facts.campaigns.every(c => /purchase/i.test(c.objective))) {
    const value = (period: "current" | "previous") => sum(facts.campaigns, period, "purchaseValue");
    const roas = (period: "current" | "previous") => { const total = value(period); const spend = facts.campaigns.reduce((n,c) => n+(c[period].roasSpend ?? c[period].spend),0); return total != null && spend > 0 ? total/spend : null; };
    cards.push({key:"roas",label:"Purchase ROAS",current:roas("current"),previous:roas("previous"),unit:"multiple"});
  } else if (facts.campaigns.length && facts.campaigns.every(c => c.objective === "LANDING PAGE VIEWS")) {
    cards.push(deliveryMetrics(facts.current, facts.previous).find(m => m.key === "link_clicks")!);
  } else if (
    facts.campaigns.some((c) =>
      /website|landing|link click|purchase/i.test(c.objective),
    )
  )
    cards.push({
      key: "landing_page_views",
      label: "Landing page views",
      current:
        facts.current.landingPageViews ??
        sum(facts.campaigns, "current", "landingPageViews"),
      previous:
        facts.previous.landingPageViews ??
        sum(facts.campaigns, "previous", "landingPageViews"),
    });
  return cards;
}

export function remainingAccountMetrics(facts: import("./facts").PerformanceFacts): DashboardMetric[] {
  const highlights = accountHighlightMetrics(facts);
  const highlighted = new Set(highlights.map(m => m.key));
  const selected = new Set(facts.campaigns.flatMap(c => campaignComparisonMetrics(c).map(m => m.key)));
  if (facts.campaigns.some(c => c.objective === "REACH")) selected.add("reach");
  const delivery = deliveryMetrics(facts.current, facts.previous).filter(m => selected.has(m.key) && !highlighted.has(m.key));
  const secondaryFields: [string, string, keyof PeriodMetrics, DashboardMetric["unit"]?][] = [
    ["conversions_add_to_cart", "Add to cart", "addToCart"],
    ["conversions_checkout", "Initiate checkout", "initiateCheckout"],
    ["landing_page_views", "Landing page views", "landingPageViews"],
    ["cost_per_landing_page_view", "Cost per landing page view", "landingPageCost", "money"],
    ["purchase_value", "Purchases conversion value", "purchaseValue", "money"],
  ];
  const value = (period: "current" | "previous", field: keyof PeriodMetrics): number | null | undefined => {
    if (facts[period][field] != null) return facts[period][field];
    if (field === "landingPageCost") { const views = value(period,"landingPageViews"); return views != null && views > 0 ? facts[period].spend/views : null; }
    const members = field === "purchaseValue" ? facts.campaigns.filter(c=>/purchase/i.test(c.objective)) : facts.campaigns;
    return members.length && members.every(c => c[period][field] != null || (c[period].spend === 0 && c[period].impressions === 0)) ? members.reduce((n,c)=>n+(c[period][field] ?? 0),0) : null;
  };
  const extras = secondaryFields.filter(([key]) => selected.has(key) && !highlighted.has(key)).map(([key,label,field,unit]) => ({key,label,current:value("current",field),previous:value("previous",field),unit}));
  return [...delivery, ...extras].filter(metric => {
    // Account-scope unique reach is never synthesized by summing campaigns.
    const prefix = metric.key === "link_clicks" && facts.campaigns.every(c => c.objective === "LINK CLICKS") ? "results:" : metric.key === "cpc_link" && facts.campaigns.every(c => c.objective === "LINK CLICKS") ? "cpr:" : metric.key === "reach" && facts.campaigns.length === 1 && facts.campaigns[0].objective === "REACH" ? "results:" : null;
    return !prefix || !highlights.some(card => card.key.startsWith(prefix) && card.current === metric.current && card.previous === metric.previous && (metric.current != null || metric.previous != null));
  });
}

/** Keep goal-specific outcomes prominent without repeating the same metrics below. */
export function campaignHighlightMetrics(
  c: CampaignPerformance,
): DashboardMetric[] {
  const all = campaignComparisonMetrics(c);
  const cards = ["spend", "results", "cpr"].map((key) =>
    all.find((metric) => metric.key === key)!,
  );
  if (/purchase/i.test(c.objective)) return [...cards, all.find(m => m.key === "roas")!];
  // Use the wizard's canonical objective pack, never its optional CSV extras:
  // API data can contain incidental website activity even for instant forms.
  const aliases: Record<string, string> = {
    cpc_link_click: "cpc_link",
    cost_per_lpv: "cost_per_landing_page_view",
    results_roas: "roas",
    add_to_cart: "conversions_add_to_cart",
    initiate_checkout: "conversions_checkout",
  };
  const preferred = (packForResultLabel(c.objective)?.keys.slice(6) ?? []).map(
    (key) => aliases[key] ?? key,
  );
  for (const key of [...preferred, "ctr", "impressions", "reach"]) {
    const metric = all.find(
      (m) =>
        m.key === key &&
        !cards.some((card) => card.key === key) &&
        (m.current != null || m.previous != null),
    );
    if (metric) return [...cards, metric];
  }
  return cards;
}

/** Collapse only proven duplicates; a single campaign does not imply identical account reach. */
export function duplicateAccountTotals(
  facts: import("./facts").PerformanceFacts,
): boolean {
  if (facts.campaigns.length !== 1) return false;
  const campaign = facts.campaigns[0];
  const fields: (keyof PeriodMetrics)[] = [
    "spend",
    "impressions",
    "reach",
    "clicks",
    "ctr",
    "cpc",
    "linkClicks",
    "linkCpc",
    "landingPageViews",
    "landingPageCost",
    "metaLeads",
    "websiteLeads",
    "purchases",
    "purchaseValue",
    "roas",
    "addToCart",
    "initiateCheckout",
  ];
  return (["current", "previous"] as const).every((period) =>
    fields.every((field) => {
      const a = facts[period][field],
        b = campaign[period][field];
      if (a == null || b == null) return a == null && b == null;
      return (
        Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 0.000001
      );
    }),
  );
}
