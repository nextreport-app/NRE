import type {
  PerformanceFacts,
  CampaignPerformance,
} from "../performance-monitor/facts";
import type { WebsiteSnapshot } from "../website-dashboard/model";
import type { GscSnapshot } from "../search-console/model";
import type { SocialOverview, SocialMode } from "../social/model";
export interface PerformanceDecision {
  id: string;
  scope: string;
  goal: string;
  kind: "attention" | "opportunity" | "measurement";
  title: string;
  observation: string;
  evidence: Array<{ label: string; current: string; previous: string }>;
  explanation: string;
  checks: string[];
  experiment: string;
  measure: string;
  caution: string;
  rank: number;
}
const known = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0;
const count = (n: number) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(n);
const percent = (n: number) => `${(n * 100).toFixed(1)}%`;
const change = (a: number, b: number) => (b > 0 ? a / b - 1 : null);
const fall = (a: number, b: number, threshold = 0.2) =>
  b > 0 && a / b <= 1 - threshold;
const rise = (a: number, b: number, threshold = 0.2) =>
  b > 0 && a / b >= 1 + threshold;
const ratio = (a: unknown, b: unknown) =>
  known(a) && known(b) && b > 0 && a <= b ? a / b : null;
const row = (label: string, a: number, b: number, format = count) => ({
  label,
  current: format(a),
  previous: format(b),
});
const caution =
  "This is an observed association, not proof of a cause. Check tracking, attribution, promotions and other changes before acting.";
const measure =
  "Compare completed periods with the same weekday mix. Change one major variable, keep a control where feasible, and evaluate result volume and cost together before expanding.";
function equalWindows(
  a: { startIso: string; endIso: string },
  b: { startIso: string; endIso: string },
) {
  const valid = (date: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date + "T12:00Z")) &&
    new Date(date + "T12:00Z").toISOString().slice(0, 10) === date;
  if (![a.startIso, a.endIso, b.startIso, b.endIso].every(valid)) return false;
  const days = (p: typeof a) =>
    (Date.parse(p.endIso) - Date.parse(p.startIso)) / 86400000 + 1;
  return (
    Number.isInteger(days(a)) &&
    days(a) > 0 &&
    days(a) === days(b) &&
    b.endIso < a.startIso
  );
}
function campaignDecision(
  c: CampaignPerformance,
  currency: string,
  valueReliable = true,
): PerformanceDecision {
  const a = c.current,
    b = c.previous,
    money = (n: number) =>
      new Intl.NumberFormat("en", {
        style: "currency",
        currency,
        maximumFractionDigits: 2,
      }).format(n);
  const base = {
    id: `${c.id ?? c.name}`,
    scope: c.name,
    goal: c.objective,
    rank: a.spend,
    kind: "measurement" as PerformanceDecision["kind"],
    title: "Build a dependable baseline",
    observation: `${money(a.spend)} spent with ${known(a.results) ? count(a.results) : "unavailable"} reported ${c.objective}.`,
    evidence:
      known(a.spend) && known(b.spend)
        ? [row("Spend", a.spend, b.spend, money)]
        : [],
    explanation:
      "There is not yet enough comparable outcome evidence to recommend scaling or diagnose a decline.",
    checks: [
      "Confirm the optimization goal and result event match the business outcome.",
      "Check conversion tracking and attribution settings, then collect a comparable completed period.",
    ],
    experiment:
      "Keep a stable baseline before changing budget, audience and creative together.",
    measure,
    caution,
  };
  if (
    !c.comparableResults ||
    c.targetMismatch ||
    !known(a.results) ||
    !known(b.results) ||
    a.results < 10 ||
    b.results < 10
  ) {
    if (
      c.comparableResults &&
      !c.targetMismatch &&
      a.results === 0 &&
      known(a.linkClicks) &&
      a.linkClicks >= 50
    ) {
      base.kind = "attention";
      base.title = "Check the result path before spending more";
      base.observation = `${count(a.linkClicks)} link clicks and ${money(a.spend)} spent, with zero reported ${c.objective}.`;
      base.explanation =
        "Zero reported results can reflect delivery, the offer, destination friction, attribution lag or tracking. Clicks alone cannot distinguish these.";
      base.checks = [
        "Complete the actual user journey on mobile and confirm the intended result event fires.",
        "Inspect the ad destination, offer and reporting delay before treating this as a website or audience problem.",
      ];
    }
    return base;
  }
  const outcomes = row(c.objective, a.results, b.results);
  base.evidence.push(outcomes);
  const ca = known(a.cpr) && a.cpr > 0 ? a.cpr : a.spend / a.results,
    cb = known(b.cpr) && b.cpr > 0 ? b.cpr : b.spend / b.results;
  base.evidence.push(row(c.costLabel, ca, cb, money));
  if (
    c.target?.maxCpr &&
    c.target.objective === c.objective &&
    ca > c.target.maxCpr
  ) {
    base.kind = "attention";
    base.title = "Results are above your cost target";
    base.observation = `${count(a.results)} ${c.objective} at ${money(ca)} each, against your ${money(c.target.maxCpr)} target.`;
    base.evidence.push({
      label: "Your cost target",
      current: money(c.target.maxCpr),
      previous: "Historical target not tracked",
    });
    base.explanation =
      "The measured cost is above the target you set. The target is a business constraint, not a diagnosis of why cost increased.";
    base.checks = [
      "Verify that the target reflects current margins or qualified-lead value.",
      "Inspect delivery, click response and the conversion journey before choosing one intervention.",
    ];
    base.experiment =
      "Prioritize the weakest evidenced stage rather than changing all campaign settings.";
    return base;
  }
  if (
    valueReliable &&
    /purchase/i.test(c.objective) &&
    known(a.roas) &&
    known(b.roas) &&
    ((c.target?.minRoas &&
      c.target.objective === c.objective &&
      a.roas < c.target.minRoas) ||
      fall(a.roas, b.roas))
  ) {
    return {
      ...base,
      kind: "attention",
      title: "Check revenue efficiency before expanding",
      observation: `Purchase ROAS is ${count(a.roas)}× versus ${count(b.roas)}×, alongside ${count(a.results)} reported purchases.`,
      evidence: [
        ...base.evidence,
        row("Purchase ROAS", a.roas, b.roas, (n) => `${count(n)}×`),
      ],
      explanation:
        "More purchases or a lower purchase cost can still accompany weaker revenue per unit of spend. Order value, product mix, attribution and value tracking can change ROAS; it does not directly measure profit.",
      checks: [
        "Verify purchase values/currency and inspect order value, refunds and product mix in the store.",
        "Compare ROAS with your margin-based target and conversion lag before allocating more budget.",
      ],
      experiment:
        "Test a value-relevant offer or product mix with a control; preserve the existing campaign until the revenue evidence is understood.",
      measure:
        "Evaluate purchase value, purchase count, ROAS and actual contribution margin together. " +
        measure,
    };
  }
  const delivery =
    a.impressions >= 1000 &&
    b.impressions >= 1000 &&
    known(a.linkClicks) &&
    known(b.linkClicks) &&
    a.linkClicks >= 30 &&
    b.linkClicks >= 30;
  const la = delivery ? ratio(a.linkClicks, a.impressions) : null,
    lb = delivery ? ratio(b.linkClicks, b.impressions) : null;
  const arrivalA = ratio(a.landingPageViews, a.linkClicks),
    arrivalB = ratio(b.landingPageViews, b.linkClicks);
  if (
    arrivalA !== null &&
    arrivalB !== null &&
    known(a.linkClicks) &&
    known(b.linkClicks) &&
    a.linkClicks >= 100 &&
    b.linkClicks >= 100 &&
    fall(arrivalA, arrivalB)
  ) {
    return {
      ...base,
      kind: "attention",
      title: "Investigate the click-to-page handoff",
      observation: `Landing-page views per link click fell from ${percent(arrivalB)} to ${percent(arrivalA)}.`,
      evidence: [
        ...base.evidence,
        row("LP views / link clicks", arrivalA, arrivalB, percent),
      ],
      explanation:
        "Fewer recorded landing-page views accompany each link click. Loading, redirects, accidental clicks, consent and event measurement are possible explanations.",
      checks: [
        "Open the exact ad URL on mobile and inspect redirects, loading and consent behavior.",
        "Compare tracking, destination and placement changes; validate landing-page-view measurement.",
      ],
      experiment:
        "Test a faster, message-matched destination against the existing page after verifying measurement.",
      measure:
        "Track landing-page views per link click together with the campaign’s real result cost and volume. " +
        measure,
    };
  }
  const website = /offsite_conversion\.fb_pixel_(purchase|lead)|website/i.test(
    c.resultAction ?? "",
  );
  const resultPerViewA = ratio(a.results, a.landingPageViews),
    resultPerViewB = ratio(b.results, b.landingPageViews);
  if (
    website &&
    resultPerViewA !== null &&
    resultPerViewB !== null &&
    known(a.landingPageViews) &&
    known(b.landingPageViews) &&
    a.landingPageViews >= 100 &&
    b.landingPageViews >= 100 &&
    fall(resultPerViewA, resultPerViewB) &&
    (!la || !lb || !fall(la, lb))
  ) {
    return {
      ...base,
      kind: "attention",
      title: "Review the destination and conversion journey",
      observation: `Reported ${c.objective} per landing-page view fell from ${percent(resultPerViewB)} to ${percent(resultPerViewA)}.`,
      evidence: [
        ...base.evidence,
        row("Results / LP views", resultPerViewA, resultPerViewB, percent),
      ],
      explanation:
        "The decline is visible after the recorded page visit. Offer changes, traffic mix, measurement or website friction are hypotheses—not a confirmed CRO problem.",
      checks: [
        "Validate the website result event and check attribution/consent changes.",
        "Test the page, form or checkout on mobile: message match, errors, required fields, shipping costs and payment availability.",
      ],
      experiment:
        "Test one evidence-backed form, checkout or landing-page improvement with a control.",
      measure:
        "Use GA4 or your own event funnel to validate sequential drop-off. Meta-attributed action ratios are not a same-user funnel or an incremental conversion rate. " +
        measure,
    };
  }
  if (delivery && la !== null && lb !== null && fall(la, lb)) {
    return {
      ...base,
      kind: "attention",
      title: "Refresh the message before widening spend",
      observation: `Link click-through rate fell from ${percent(lb)} to ${percent(la)} across comparable periods.`,
      evidence: [...base.evidence, row("Link CTR", la, lb, percent)],
      explanation:
        "Response to the ads weakened. Creative wear, audience mix and placement changes could each contribute; campaign averages cannot identify a particular tired ad.",
      checks: [
        "Open Creative explorer and compare individual ads with enough delivery.",
        "Check placement mix and frequency trends before calling this creative fatigue.",
      ],
      experiment:
        "Test a distinct hook, offer or visual against the current control while keeping the audience and goal stable.",
      measure:
        "Evaluate link response, downstream result cost and result volume together. " +
        measure,
    };
  }
  if (rise(ca, cb))
    return {
      ...base,
      kind: "attention",
      title: "Result cost rose—separate auction and conversion effects",
      observation: `${c.costLabel} increased from ${money(cb)} to ${money(ca)} with ${count(a.results)} current results.`,
      explanation:
        "The cost increase is measurable, but these totals do not isolate the cause. More expensive delivery, weaker click response and lower conversion efficiency can produce the same outcome.",
      checks: [
        "Compare CPM, link CTR and cost per link click to locate the change.",
        "Then inspect the destination/result event and compare audience or placement mix.",
      ],
      experiment:
        "Choose one intervention only after identifying the stage with supporting evidence.",
      measure,
    };
  if (
    (rise(a.results, b.results, 0.15) && ca <= cb * 1.05) ||
    (fall(ca, cb, 0.15) && a.results >= b.results * 0.9)
  )
    return {
      ...base,
      kind: "opportunity",
      title: "A candidate for a controlled expansion test",
      observation: `${count(a.results)} ${c.objective} at ${money(ca)} each versus ${count(b.results)} at ${money(cb)}.`,
      explanation:
        "Result volume and cost support an improvement hypothesis. This does not prove profitability, lead quality, incrementality or that a larger budget will behave the same.",
      checks: [
        "Confirm purchase margin/ROAS or qualified-lead quality, not just attributed result count.",
        "Check delivery stability, available budget and audience overlap before expanding.",
      ],
      experiment:
        "Test a small, controlled expansion of the proven setup with an explicit stop rule; avoid changing creative and targeting simultaneously.",
      measure:
        "Keep cost within your approved target while checking marginal result volume and business quality. " +
        measure,
    };
  return {
    ...base,
    kind: "measurement",
    title: "No strong change warrants a broad reset",
    observation: `${count(a.results)} ${c.objective} at ${money(ca)} each, compared with ${count(b.results)} at ${money(cb)}.`,
    explanation:
      "These aggregate results do not show a large enough consistent shift to justify a confident scaling or repair recommendation.",
    checks: [
      "Review individual creatives, placements and result quality for hidden differences.",
      "Check promotions, tracking and settings changes before interpreting normal variation.",
    ],
    experiment:
      "Keep the control stable and run one focused creative or landing-page experiment.",
    measure,
  };
}
export function metaDecisions(
  facts: PerformanceFacts,
  currency: string,
): PerformanceDecision[] {
  if (!equalWindows(facts.periodA, facts.periodB)) return [];
  return facts.campaigns
    .filter((c) => known(c.current.spend) && c.current.spend > 0)
    .map((c, index) => {
      const d = campaignDecision(c, currency, !facts.valueWarning);
      return {
        ...d,
        id: `${c.id ?? `${c.name}:${c.objective}:${index}`}:${d.title}`,
      };
    })
    .sort(
      (a, b) =>
        ({ attention: 0, opportunity: 1, measurement: 2 })[a.kind] -
          { attention: 0, opportunity: 1, measurement: 2 }[b.kind] ||
        b.rank - a.rank,
    );
}
export function websiteDecisions(s: WebsiteSnapshot): PerformanceDecision[] {
  if (!equalWindows(s.currentPeriod, s.previousPeriod)) return [];
  const a = s.current,
    b = s.previous;
  if (
    !known(a.sessions) ||
    !known(b.sessions) ||
    a.sessions < 100 ||
    b.sessions < 100
  )
    return [];
  const base: PerformanceDecision = {
    id: "website-quality",
    scope: s.property.displayName,
    goal: "Website quality",
    kind: "measurement",
    title: "Connect traffic growth to a business outcome",
    observation: `${count(a.sessions)} sessions versus ${count(b.sessions)} in the preceding period.`,
    evidence: [row("Sessions", a.sessions, b.sessions)],
    explanation:
      "Traffic alone cannot establish business value. Key events must represent the outcomes you care about, and repeated events are not unique customers.",
    checks: [
      "Confirm key-event definitions and tracking before comparing outcomes.",
      "Review landing pages and acquisition channels, then validate the actual journey with GA4 funnel events.",
    ],
    experiment:
      "Choose one high-traffic destination and test one friction reduction against a control.",
    measure:
      "Use GA4’s native session key-event rate plus business quality and volume. Avoid deriving a conversion rate from key events divided by sessions.",
    caution,
    rank: a.sessions,
  };
  if (
    known(a.sessionKeyEventRate) &&
    known(b.sessionKeyEventRate) &&
    known(a.keyEvents) &&
    known(b.keyEvents) &&
    a.keyEvents >= 10 &&
    b.keyEvents >= 10 &&
    fall(a.sessionKeyEventRate, b.sessionKeyEventRate)
  )
    return [
      {
        ...base,
        kind: "attention",
        title: "Traffic is converting in fewer sessions",
        observation: `The native session key-event rate fell from ${percent(b.sessionKeyEventRate)} to ${percent(a.sessionKeyEventRate)}.`,
        evidence: [
          ...base.evidence,
          row(
            "Session key-event rate",
            a.sessionKeyEventRate,
            b.sessionKeyEventRate,
            percent,
          ),
        ],
        explanation:
          "Fewer sessions include a configured key event. Traffic mix, event changes, consent and journey friction are possible explanations; the dashboard cannot inspect your form or page directly.",
      },
    ];
  if (
    known(a.engagementRate) &&
    known(b.engagementRate) &&
    rise(a.sessions, b.sessions) &&
    fall(a.engagementRate, b.engagementRate)
  )
    return [
      {
        ...base,
        kind: "attention",
        title: "More visits are not translating into stronger engagement",
        observation: `Sessions rose ${percent(change(a.sessions, b.sessions)!)} while engagement rate fell from ${percent(b.engagementRate)} to ${percent(a.engagementRate)}.`,
        evidence: [
          ...base.evidence,
          row("Engagement rate", a.engagementRate, b.engagementRate, percent),
        ],
        explanation:
          "The additional traffic may differ in intent, destination or measurement. Compare channel and landing-page mix before attributing the decline to page quality.",
      },
    ];
  return [base];
}
export function searchDecisions(s: GscSnapshot): PerformanceDecision[] {
  if (!equalWindows(s.currentPeriod, s.previousPeriod)) return [];
  const a = s.current,
    b = s.previous;
  if (
    !known(a.impressions) ||
    !known(b.impressions) ||
    a.impressions < 500 ||
    b.impressions < 500 ||
    a.clicks < 20 ||
    b.clicks < 20
  )
    return [];
  const base: PerformanceDecision = {
    id: "search-discovery",
    scope: s.siteUrl,
    goal: "Organic search",
    kind: "measurement",
    title: "Turn search visibility into a focused page experiment",
    observation: `${count(a.clicks)} clicks from ${count(a.impressions)} impressions versus ${count(b.clicks)} clicks from ${count(b.impressions)} impressions.`,
    evidence: [
      row("Clicks", a.clicks, b.clicks),
      row("Impressions", a.impressions, b.impressions),
    ],
    explanation:
      "Site totals can hide query, page, country and device changes. Average position is impression-weighted and is not a fixed rank for every query.",
    checks: [
      "Inspect queries and pages with meaningful impressions and confirm search intent.",
      "Check indexing and the actual search result before editing the page.",
    ],
    experiment:
      "Improve one relevant page’s title, description or content-intent match; record the change date.",
    measure:
      "Compare relevant query/page clicks and CTR after recrawling, considering position, seasonality and query mix. Do not judge an SEO change immediately.",
    caution,
    rank: a.impressions,
  };
  if (
    known(a.ctr) &&
    known(b.ctr) &&
    fall(a.ctr, b.ctr) &&
    a.impressions >= b.impressions * 0.9
  )
    return [
      {
        ...base,
        kind: "attention",
        title: "Visibility is holding, but fewer impressions become clicks",
        observation: `Organic CTR fell from ${percent(b.ctr)} to ${percent(a.ctr)} while impressions remained at least 90% of the previous level.`,
        evidence: [...base.evidence, row("Organic CTR", a.ctr, b.ctr, percent)],
        explanation:
          "Query/device mix, ranking distribution and search-result features can change CTR. Title or snippet relevance is a hypothesis to check, not a proven cause.",
      },
    ];
  if (
    known(a.position) &&
    known(b.position) &&
    a.position - b.position >= 2 &&
    fall(a.clicks, b.clicks)
  )
    return [
      {
        ...base,
        kind: "attention",
        title: "Investigate the pages behind the search decline",
        observation: `Clicks fell while average position worsened from ${count(b.position)} to ${count(a.position)}.`,
        evidence: [
          ...base.evidence,
          row("Average position · lower is better", a.position, b.position),
        ],
        checks: [
          "Identify affected pages and queries; distinguish brand demand from non-brand visibility.",
          "Check indexing, content/site changes and search intent before changing titles across the site.",
        ],
      },
    ];
  return [base];
}
export function socialDecisions(
  s: SocialOverview,
  mode: SocialMode,
): PerformanceDecision[] {
  const reach = s.metrics.find((m) => m.key === "reach" || m.key === "viewers"),
    interaction = s.metrics.find((m) => m.key === "interactions");
  const a = reach?.current[mode]?.value,
    b = reach?.previous[mode]?.value,
    x = interaction?.current[mode]?.value,
    y = interaction?.previous[mode]?.value;
  if (
    !known(a) ||
    !known(b) ||
    a < 100 ||
    b < 100 ||
    !known(x) ||
    !known(y) ||
    x < 10 ||
    y < 10
  )
    return [];
  return [
    {
      id: `social-${s.platform}-${mode}`,
      scope:
        s.platform === "facebook"
          ? "Facebook Page"
          : "Instagram professional account",
      goal: "Content engagement",
      kind: rise(a, b) && x <= y ? "attention" : "measurement",
      title:
        rise(a, b) && x <= y
          ? "Broader distribution has not brought more interactions"
          : "Design the next content test around your goal",
      observation: `${count(a)} ${reach!.label.toLowerCase()} and ${count(x)} interactions, versus ${count(b)} and ${count(y)} previously.`,
      evidence: [row(reach!.label, a, b), row("Interactions", x, y)],
      explanation:
        "Distribution and interactions measure different outcomes. Publishing volume, content mix and audience changes can explain this pattern; these totals do not identify a winning format.",
      checks: [
        "Use Content explorer to compare posts of similar format and age; its counters are lifetime observations, not engagement earned only in these dates.",
        "Match the content goal to the desired behavior: discovery, meaningful engagement or business enquiries.",
      ],
      experiment:
        "Test one topic/hook or format against a comparable control, keeping publishing cadence reasonably stable.",
      measure:
        "Compare the chosen native metric and business outcomes over comparable completed periods. Do not sum daily unique reach or treat interactions as verified leads.",
      caution,
      rank: a,
    },
  ];
}
