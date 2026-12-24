import { prisma } from "../prisma";
import { resolveClientUser } from "../client-provider-connections";
import { readPerformanceSnapshot, isPerformanceFresh } from "../performance-monitor/facts";
import { parseWebsiteSnapshot, websiteSnapshotFresh, websiteRequestedRange, websitePeriods } from "../website-dashboard/model";
import { websiteConnectionKey } from "../website-dashboard/service";
import { gscConnectionKey } from "../search-console/service";
import { parseGscSnapshot, gscPeriods } from "../search-console/model";
import { decisionSchema } from "../investigations/model";
import { ServiceError } from "../service-error";
import type { CompassContext, Source, DecisionMemory } from "./model";
import { crmCompassSource } from "./crm-evidence";
const accountKey = (value: string | null) => value?.replace(/^act_/, "");
/** Read only; credentials and raw snapshots never leave this module. */
export async function loadCompassContext(userId: string, clientId: string, days: 7 | 30, now = new Date()): Promise<CompassContext> {
  const client = await prisma.client.findFirst({ where: { id: clientId, userId } });
  if (!client) throw new ServiceError("Client not found.", 404);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { metaAdsEnabled: true, metaAccessToken: true, ga4Enabled: true, ga4RefreshToken: true, gscEnabled: true, gscRefreshToken: true } });
  if (!user) throw new ServiceError("Client not found.", 404);
  const grant = await resolveClientUser(user, client);
  const href = (path: string) => `/performance/${path}?client=${encodeURIComponent(client.id)}&period=${days}`;
  const sources: Source[] = [
    { id: "meta", name: "Meta Ads", href: href("meta-ads"), status: "missing", checkedAt: null, timezone: client.timezone, current: null, previous: null, note: "Connect Meta and update this reporting period in the dashboard.", metrics: [] },
    { id: "ga4", name: "Website Traffic (GA4)", href: href("google-analytics"), status: "missing", checkedAt: null, timezone: client.timezone, current: null, previous: null, note: "Connect GA4, choose a property and update this period.", metrics: [] },
    { id: "search", name: "Google Search Console", href: href("search-console"), status: "missing", checkedAt: null, timezone: "America/Los_Angeles", current: null, previous: null, note: "Connect Search Console, choose a site and update this period.", metrics: [] },
  ];
  if (grant?.ga4Enabled && grant.ga4RefreshToken) {
    sources[1].note = client.ga4PropertyId
      ? "Update GA4 for the selected period in the dashboard."
      : "Choose a GA4 property for this client and update the dashboard.";
  }
  if (grant?.gscEnabled && grant.gscRefreshToken) {
    sources[2].note = client.gscSiteUrl
      ? "Update Search Console for the selected period in the dashboard."
      : "Choose a Search Console site for this client and update the dashboard.";
  }
  if (grant?.metaAdsEnabled && grant.metaAccessToken) {
    sources[0].note = client.metaAdAccountId
      ? "Update Meta Ads for the selected period in the dashboard."
      : "Choose a Meta ad account for this client and update the dashboard.";
  }
  if (grant?.metaAdsEnabled && grant.metaAccessToken && client.metaAdAccountId && !client.performanceMonitorEnabled) sources[0].note = "Enable performance comparisons in the Meta dashboard, then update this period.";
  if (grant?.metaAdsEnabled && grant.metaAccessToken && client.metaAdAccountId && client.performanceMonitorEnabled) {
    const snapshot = readPerformanceSnapshot(client.performanceMonitorSnapshot, client, now);
    if (snapshot?.error) sources[0].note = "The Meta Ads refresh failed. Retry in the dashboard.";
    if (snapshot?.facts && !snapshot.error) {
      const source = sources[0], facts = snapshot.facts;
      Object.assign(source, { checkedAt: snapshot.checkedAt, current: facts.periodA, previous: facts.periodB });
      const expected = websitePeriods(days, client.timezone, now).currentPeriod;
      const matching = facts.periodA.startIso === expected.startIso && facts.periodA.endIso === expected.endIso;
      const shift = (day:string,n:number) => new Date(Date.parse(day+"T12:00Z")+n*86400000).toISOString().slice(0,10);
      const fresh = matching && isPerformanceFresh(snapshot,now) && facts.periodA.startIso === shift(facts.periodA.endIso,1-days) && facts.periodB.endIso === shift(facts.periodA.startIso,-1) && facts.periodB.startIso === shift(facts.periodA.startIso,-days);
      source.status = !fresh ? "stale" : facts.metricsWarning || facts.valueWarning ? "partial" : "ready";
      source.note = !matching ? "The saved Meta dates differ from this selection. Apply this period and update Meta." : source.status === "ready" ? "Saved Meta data is current for this selection. Platform attribution can still be revised." : "Update Meta or review its data-quality notices before interpreting changes.";
      if (source.status === "ready" && facts.empty) source.note = "No campaigns had spend for this selection.";
      if (source.status === "ready") source.metrics = [
        { label: "Ad spend", current: facts.current.spend, previous: facts.previous.spend, unit: "money" },
        ...([['Website leads','websiteLeads'],['Meta form leads','metaLeads'],['Purchases','purchases'],['Link clicks','linkClicks']] as const).map(([label,key]) => ({ label, current: facts.current[key] ?? null, previous: facts.previous[key] ?? null, outcome: key !== "linkClicks" })),
      ];
      if (source.status === "ready") {
        const campaigns = [...facts.campaigns].filter(c => c.comparableResults && !c.targetMismatch).sort((a,b) => b.current.spend-a.current.spend).slice(0,12);
        source.metrics.push(...campaigns.map(c => ({ label: `${c.name.slice(0,250)} · ${c.objective.toLowerCase()}`, current: c.current.results, previous: c.previous.results, outcome: true })));
      }
    }
  }
  // Every stored source is bound to this client, property/site, current grant and exact range.
  // The calendar picker writes the custom slot (0), even for "Last 7 days".
  // At most two rows per source. A newer failed refresh must not be hidden
  // by a successful but older snapshot of the same dates.
  const { current: searchDates } = gscPeriods(days, now);
  const searchKey = searchDates.startIso + ":" + searchDates.endIso;
  const newest = [{ lastAttemptAt: { sort: "desc", nulls: "last" } }, { checkedAt: { sort: "desc", nulls: "last" } }] as const;
  const [webRows, searchRows, memories, crm] = await Promise.all([
    client.ga4PropertyId && grant?.ga4Enabled && grant.ga4RefreshToken ? prisma.websiteDashboardSnapshot.findMany({
      where: { clientId, days: { in: [days, 0] }, propertyId: client.ga4PropertyId, connectionKey: websiteConnectionKey(grant.ga4RefreshToken) },
      orderBy: [...newest],
    }) : [],
    client.gscSiteUrl && grant?.gscEnabled && grant.gscRefreshToken ? prisma.searchConsoleSnapshot.findMany({
      where: { clientId, siteUrl: client.gscSiteUrl, connectionKey: gscConnectionKey(grant.gscRefreshToken),
        OR: [{ days, rangeKey: String(days) }, { days: 0, rangeKey: searchKey }] },
      orderBy: [...newest],
    }) : [],
    client.metaAdAccountId ? prisma.performanceInvestigation.findMany({ where: { userId, clientId, sourceKey: accountKey(client.metaAdAccountId) }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, status: true, createdAt: true, baselineJson: true, reviewJson: true } }) : [],
    prisma.crmSource.findUnique({ where: { clientId }, select: { provider: true, version: true, configJson: true, snapshotJson: true, lastError: true } }),
  ]);
  const rolling = webRows.find(row => row.days === days);
  const website = webRows.find(row => {
    if (row.days === days) return true;
    const custom = parseWebsiteSnapshot(row.dataJson, client.ga4PropertyId!, 0);
    if (custom) {
      // The schema already validates both consecutive periods and their lengths.
      return custom.days === days && custom.currentPeriod.endIso ===
        websitePeriods(days, custom.property.timezone, now).currentPeriod.endIso;
    }
    // A failed first custom refresh can contain only the requested dates.
    if (!row.error) return false;
    const requested = websiteRequestedRange(row.dataJson);
    if (!requested) return false;
    // Without a property timezone the failed request cannot establish
    // that its calendar dates match the selected rolling period.
    if (!rolling) return false;
    const saved = parseWebsiteSnapshot(rolling.dataJson, client.ga4PropertyId!, days);
    return saved && requested.startIso === saved.currentPeriod.startIso &&
      requested.endIso === saved.currentPeriod.endIso;
  });
  const web = website && parseWebsiteSnapshot(website.dataJson, client.ga4PropertyId!, website.days === 0 ? 0 : days);
  if (website?.error) sources[1].note = "The GA4 refresh failed. Retry in the dashboard.";
  if (website && web) {
    const source = sources[1];
    Object.assign(source, { checkedAt: web.checkedAt, current: web.currentPeriod, previous: web.previousPeriod, timezone: web.property.timezone });
    source.status = website.error || !websiteSnapshotFresh(web, now) ? "stale" : web.warnings.length ? "partial" : "ready";
    source.note = website.error ? source.note : source.status === "ready" ? "Saved GA4 data; key events are not automatically qualified leads or sales. Recent GA4 data may still settle." : "Update GA4 or review its data-quality notices before interpreting changes.";
    if (source.status === "ready" && web.empty) source.note = "GA4 recorded no activity for this selection.";
    if (source.status === "ready") source.metrics = ["sessions", "keyEvents"].map(key => ({ label: key === "sessions" ? "Website sessions" : "Website key events", current: web.current[key as "sessions" | "keyEvents"], previous: web.previous[key as "sessions" | "keyEvents"] }));
  }
  const search = searchRows.find(row => row.days === days || row.rangeKey === searchKey);
  const gsc = search && parseGscSnapshot(search.dataJson, client.gscSiteUrl!);
  if (search?.error) sources[2].note = "The Search Console refresh failed. Retry in the dashboard.";
  if (search && gsc) {
    const source = sources[2], age = now.getTime() - Date.parse(gsc.checkedAt);
    Object.assign(source, { checkedAt: gsc.checkedAt, current: gsc.currentPeriod, previous: gsc.previousPeriod });
    source.status = !search.error && gsc.days === days && gsc.rangeKey === search.rangeKey && age >= 0 && age < 26 * 3600000 && gsc.currentPeriod.startIso === searchDates.startIso && gsc.currentPeriod.endIso === searchDates.endIso ? "ready" : "stale";
    source.note = search.error ? source.note : source.status === "ready" ? "Search Console uses Pacific dates and a three-day reporting cutoff; search clicks are not GA4 sessions." : "Update Search Console for the latest available completed dates.";
    if (source.status === "ready" && gsc.empty) source.note = "Search Console recorded no activity for this selection.";
    if (source.status === "ready") source.metrics = ["clicks", "impressions"].map(key => ({ label: key === "clicks" ? "Organic search clicks" : "Search impressions", current: gsc.current[key as "clicks" | "impressions"], previous: gsc.previous[key as "clicks" | "impressions"] }));
  }
  const decisions: DecisionMemory[] = memories.flatMap(row => {
    try {
      const baseline = JSON.parse(row.baselineJson);
      const decision = decisionSchema.safeParse(baseline.decision);
      if (baseline.currency !== client.currency || baseline.timezone !== client.timezone || !decision.success) return [];
      const review = JSON.parse(row.reviewJson ?? "null");
      const state = ["target-met", "target-not-met", "inconclusive"].includes(review?.assessment?.state) ? review.assessment.state as string : null;
      return [{ id: row.id, change: baseline.decision.change.slice(0, 2000), date: row.createdAt.toISOString(), status: row.status, target: `${baseline.decision.success === "more-outcomes" ? "More recorded outcomes" : "Lower cost per outcome"}: ${baseline.decision.targetPercent}%`, assessment: state }];
    } catch { return []; }
  });
  sources.push(crmCompassSource(crm, client, days, now));
  return { client: { id: client.id, name: client.accountName, currency: client.currency, timezone: client.timezone }, days, checkedAt: now.toISOString(), sources, decisions };
}
