/**
 * Automatic 8-slot metric-card assignment — the campaign template's 8 fixed
 * card positions (see fill-tags.ts's CARD_SLOT_TAGS) are filled entirely by
 * the engine by default, with no wizard step required. Slots 1-3 and 6 are
 * always the same four core metrics; slots 4, 5, 7, and 8 vary by the
 * campaign's own objective — detected via objective.ts's proven
 * getResultLabels()/getResultGroups() (already computed per campaign as
 * resultLabel/costLabel, unrelated to and untouched by this module), not
 * the old detect-objective.ts broad-key classifier.
 *
 * Slots 7/8 (Part 1, plus the redundancy fix below) are chosen by pickSlot,
 * which tries each case's own candidates in priority order and skips any
 * that duplicate an earlier slot in the same card set, are a redundant
 * superset of one (per REDUNDANT_WITH — e.g. CLICKS (ALL) once LINK CLICKS
 * is already shown), or have no real, non-zero data in this CSV — a few of
 * the product's literal per-objective picks would otherwise duplicate an
 * already-assigned slot for that specific case (e.g. Reach's own slot 4 is
 * already CPM; Purchases' own slot 7 is already ROAS) — those specific
 * cases substitute the next most relevant metric instead, documented
 * case-by-case below.
 *
 * A wizard-driven metric selection (Part 3's optional Metric Review step)
 * can override this automatic assignment entirely — see report-data.ts's
 * own use of `selectedMetrics` — in which case none of this module's
 * per-objective logic runs at all.
 *
 * Extra per-objective fields (link clicks, landing page views, video views,
 * CPM, etc. — anything beyond the 4 core metrics/results/cost-per-result
 * already computed elsewhere) are read directly from the campaign's raw CSV
 * rows via meta-dictionary.ts/google-dictionary.ts's own column mappings —
 * this module is the bridge between that comprehensive dictionary and the
 * template's fixed slot system, using dynamic-metrics.ts's
 * lookupMetricValue for the actual aggregation.
 */

import { WEBSITE_SCHEDULE_BLOCKED_KEYS } from "./packs";
import { findMetaMetricByKey } from "./meta-dictionary";
import { parseCellNum } from "./format";
import { findGoogleMetricByKey } from "./google-dictionary";
import { lookupMetricValue, type DynamicMetricValue, type RawMetricRow } from "./dynamic-metrics";
import { googleObjectiveSpecForKey, type GoogleObjectiveKey } from "./detect-objective";
import { SECONDARY_FILL_KEYS, objectiveMetricKeys, slugifyObjectiveKey, type AvailableMetric, type SelectedMetric } from "./available-metrics";

/** Messaging-only CSV columns — must never appear on non-messaging campaign slides or Add-from-CSV pools. */
const MESSAGING_ONLY_METRIC_KEYS = [
  "messaging_conversations_started",
  "cost_per_conversation",
  "new_messaging_contacts",
  "cost_per_new_contact",
  "messaging_contacts",
  "cost_per_messaging_contact",
  "messages_delivered",
  "messaging_subscriptions",
  "cost_per_messaging_subscription",
  "returning_messaging_contacts",
] as const;

function withMessagingBlocked(keys: string[]): string[] {
  return [...keys, ...MESSAGING_ONLY_METRIC_KEYS];
}

/**
 * Thing 1 (three-layer objective architecture rebuild) — a hard,
 * cross-objective backstop: no campaign's slide may EVER show a card whose
 * key belongs to a DIFFERENT objective's own primary/funnel metrics,
 * regardless of which path produced the candidate (the automatic
 * per-objective assignment below, or the wizard/mixed-objective selection
 * report-data.ts/the metrics route narrow per campaign). Keyed by the same
 * lowercase, underscore-slugified form objectiveKeyFor derives from a
 * campaign's own resultLabel (see slugifyObjectiveKey) — e.g. "META FORM
 * LEADS" -> "meta_form_leads".
 */
const NEVER_KEYS_FOR_OBJECTIVE: Record<string, string[]> = {
  website_schedule: withMessagingBlocked(WEBSITE_SCHEDULE_BLOCKED_KEYS),
  meta_form_leads: withMessagingBlocked([
    "website_leads",
    "cost_per_website_lead",
    "purchases",
    "cost_per_purchase",
    "video_views",
    "thruplays",
    "app_installs",
  ]),
  website_leads: withMessagingBlocked([
    "meta_form_leads",
    "cost_per_meta_form_lead",
    "purchases",
    "cost_per_purchase",
    "video_views",
    "app_installs",
  ]),
  leads: withMessagingBlocked(["purchases", "cost_per_purchase", "video_views", "app_installs"]),
  quote_requests: withMessagingBlocked([
    "leads",
    "website_leads",
    "meta_form_leads",
    "cost_per_lead",
    "cost_per_website_lead",
    "cost_per_meta_form_lead",
    "purchases",
    "cost_per_purchase",
    "video_views",
    "app_installs",
  ]),
  purchases: withMessagingBlocked([
    "website_leads",
    "meta_form_leads",
    "cost_per_website_lead",
    "video_views",
    "app_installs",
  ]),
  initiate_checkout: withMessagingBlocked(["website_leads", "meta_form_leads", "video_views", "app_installs"]),
  add_to_cart: withMessagingBlocked(["website_leads", "meta_form_leads", "video_views", "app_installs"]),
  link_clicks: withMessagingBlocked(["cpc_all", "website_leads", "meta_form_leads", "purchases", "video_views", "app_installs"]),
  landing_page_views: withMessagingBlocked([
    "website_leads",
    "meta_form_leads",
    "purchases",
    "video_views",
    "app_installs",
  ]),
  video_views: withMessagingBlocked([
    "website_leads",
    "meta_form_leads",
    "purchases",
    "link_clicks",
    "app_installs",
  ]),
  reach: withMessagingBlocked([
    "website_leads",
    "meta_form_leads",
    "purchases",
    "video_views",
    "app_installs",
    "results",
  ]),
  awareness: withMessagingBlocked([
    "website_leads",
    "meta_form_leads",
    "purchases",
    "video_views",
    "app_installs",
    "results",
  ]),
  messaging: [
    "website_leads",
    "meta_form_leads",
    "cost_per_website_lead",
    "cost_per_meta_form_lead",
    "purchases",
    "video_views",
    "app_installs",
  ],
  app_installs: withMessagingBlocked(["website_leads", "meta_form_leads", "purchases", "video_views"]),
};
// A few of buildMetaSlots' own resultLabel cases share one objective under
// two spellings (its own switch statement literally has two case labels
// falling into the same block) — aliased to the same never-list rather than
// duplicated, so updating one always updates both.
NEVER_KEYS_FOR_OBJECTIVE.unique_reach = NEVER_KEYS_FOR_OBJECTIVE.reach;
NEVER_KEYS_FOR_OBJECTIVE.mobile_app_installs = NEVER_KEYS_FOR_OBJECTIVE.app_installs;
NEVER_KEYS_FOR_OBJECTIVE.messaging_leads = NEVER_KEYS_FOR_OBJECTIVE.messaging;
NEVER_KEYS_FOR_OBJECTIVE.messaging_conversations = NEVER_KEYS_FOR_OBJECTIVE.messaging;
NEVER_KEYS_FOR_OBJECTIVE.messaging_conversations_started = NEVER_KEYS_FOR_OBJECTIVE.messaging;
NEVER_KEYS_FOR_OBJECTIVE.conversations = NEVER_KEYS_FOR_OBJECTIVE.messaging;

/** Lowercase, underscore-slugified objective key NEVER_KEYS_FOR_OBJECTIVE is keyed by, derived from a campaign's own resultLabel the same way objectiveMetricKeys' own synthetic-key fallback does. */
export function objectiveKeyFor(resultLabel: string | null | undefined): string {
  return slugifyObjectiveKey(resultLabel || "");
}

/**
 * Nulls out any entry whose key is forbidden for `objectiveKey` (see
 * NEVER_KEYS_FOR_OBJECTIVE) — callers filter/compact afterward (buildMetaSlots
 * feeds the result straight to dedupeSlots, which already treats null as
 * "no card here"; a SelectedMetric[] caller filters out the nulls with
 * `.filter(Boolean)`). A no-op (returns `items` unchanged) for an objective
 * with no never-list at all.
 */
export function stripNeverKeys<T extends { key: string }>(items: (T | null)[], objectiveKey: string): (T | null)[] {
  const neverKeys = NEVER_KEYS_FOR_OBJECTIVE[objectiveKey] ?? [];
  if (neverKeys.length === 0) return items;
  return items.map((item) => (item && neverKeys.includes(item.key) ? null : item));
}

/** Looks up `key` in the Meta dictionary and aggregates its value over `rawRows` — "—" if the key isn't in the dictionary, the CSV has no matching column, or the aggregated value is zero (per product spec: a slot's label always shows, but a zero/missing value shows a dash, never "0"). */
function metaSlotValue(rawRows: RawMetricRow[], key: string, currencySymbol: string): string {
  const entry = findMetaMetricByKey(key);
  if (!entry || !entry.format) return "—";
  return lookupMetricValue(rawRows, { key: entry.key, format: entry.format, csvName: entry.csvName, perUnitOf: entry.perUnitOf, perUnitScale: entry.perUnitScale }, "meta", currencySymbol);
}

function googleSlotValue(rawRows: RawMetricRow[], key: string, currencySymbol: string): string {
  const entry = findGoogleMetricByKey(key);
  if (!entry || !entry.format) return "—";
  return lookupMetricValue(rawRows, { key: entry.key, format: entry.format, csvName: entry.csvName, perUnitOf: entry.perUnitOf, perUnitScale: entry.perUnitScale }, "google", currencySymbol);
}

function slot(key: string, label: string, format: DynamicMetricValue["format"], value: string, perUnitOf?: string): DynamicMetricValue {
  return { key, label, format, value, perUnitOf };
}

/**
 * key -> keys that become redundant once this (more specific) key is
 * already selected for another slot in the same card set. CLICKS (ALL)
 * (every click type) is a strict superset of LINK CLICKS (just link
 * clicks) — a campaign whose LINK CLICKS card already shows real data
 * gets no extra information from also showing the broader, less specific
 * CLICKS (ALL) figure alongside it, and it invites the reader to compare
 * two numbers that are the same metric measured two different ways
 * (bug report: a Landing Page Views campaign showing both). VIDEO PLAYS
 * (any play, however brief) is likewise a superset of VIDEO VIEWS/
 * THRUPLAYS (a real, counted view) — included even though no case below
 * currently selects VIDEO PLAYS, so a future case can't reintroduce this
 * same redundant pair without this map already covering it.
 */
const REDUNDANT_WITH: Record<string, string[]> = {
  link_clicks: ["clicks_all"],
  video_views: ["video_plays"],
  thruplays: ["video_plays"],
};

type SlotCandidate = { key: string; label: string; format: DynamicMetricValue["format"] };

const CLICKS_ALL: SlotCandidate = { key: "clicks_all", label: "CLICKS (ALL)", format: "number" };
const LINK_CLICKS: SlotCandidate = { key: "link_clicks", label: "LINK CLICKS", format: "number" };
const COST_PER_LINK_CLICK: SlotCandidate = { key: "cpc_link_click", label: "COST PER LINK CLICK", format: "currency" };
const LANDING_PAGE_VIEWS: SlotCandidate = { key: "landing_page_views", label: "LANDING PAGE VIEWS", format: "number" };
const COST_PER_LPV: SlotCandidate = { key: "cost_per_lpv", label: "COST PER LPV", format: "currency" };

/**
 * Product spec's mandatory global fallback chain for slots 7/8 (round I bug
 * fix): when a case's own objective-specific candidate(s) have no real data
 * in this CSV, these four are tried next, in this order, before the slot is
 * given up on entirely. Never assigned redundantly (REDUNDANT_WITH still
 * applies) and never assigned twice to the same card set.
 */
const FREQUENCY: SlotCandidate = { key: "frequency", label: "FREQUENCY", format: "ratio" };
const CPM: SlotCandidate = { key: "cpm", label: "CPM", format: "currency" };
const GLOBAL_FALLBACK_CHAIN: SlotCandidate[] = [LINK_CLICKS, CLICKS_ALL, FREQUENCY, CPM];

/**
 * Picks the first candidate (checked in the given priority order) that:
 * isn't already used by an earlier slot in this same card set, isn't made
 * redundant by one (per REDUNDANT_WITH — Issue 1), and actually has real,
 * non-zero data in this CSV (Issue 2 — `lookup()` already returns "—" for
 * a missing column or a zero aggregate, via dynamic-metrics.ts's
 * lookupMetricValue, so `!== "—"` is exactly "column exists AND value >
 * 0"). Once a candidate is used/redundant, it's dropped from consideration
 * entirely.
 *
 * Round I bug fix: previously, when nothing in `candidates` had real data,
 * this fell back to displaying the LAST candidate's own label with a dash
 * value — i.e. a metric NOT present in the uploaded CSV, shown by name with
 * no real number behind it. Per the product's non-negotiable rule ("never
 * assign a metric to a slot unless its column exists in the CSV AND its
 * aggregated value is non-zero"), this now instead tries the mandatory
 * global fallback chain (LINK CLICKS -> CLICKS (ALL) -> FREQUENCY -> CPM),
 * and if NONE of those have real data either, returns null — fill-tags.ts's
 * buildCampaignOrAdSetSlideXml already dashes out both the label and the
 * value for a null slot, so the slide shows a genuinely empty card rather
 * than a metric name the CSV doesn't actually support.
 */
function pickSlot(candidates: SlotCandidate[], already: Set<string>, lookup: (key: string) => string): DynamicMetricValue | null {
  const isRedundant = (key: string) => [...already].some((usedKey) => REDUNDANT_WITH[usedKey]?.includes(key));
  const isUsable = (c: SlotCandidate) => !already.has(c.key) && !isRedundant(c.key);

  for (const c of candidates.filter(isUsable)) {
    const val = lookup(c.key);
    if (val !== "—") return slot(c.key, c.label, c.format, val);
  }

  const alreadyTried = new Set(candidates.map((c) => c.key));
  for (const c of GLOBAL_FALLBACK_CHAIN.filter((c) => !alreadyTried.has(c.key) && isUsable(c))) {
    const val = lookup(c.key);
    if (val !== "—") return slot(c.key, c.label, c.format, val);
  }

  return null;
}

/**
 * Tries each candidate in order and returns the first with real, non-zero
 * CSV data — unlike pickSlot, never falls through to the global slot 7/8
 * fallback chain (LINK CLICKS/CLICKS (ALL)/FREQUENCY/CPM): this is used for
 * the "does a dedicated column exist for this metric at all" check, where
 * the caller supplies its own non-chain fallback (e.g. the campaign's
 * Results column) when nothing here has data.
 */
function firstAvailable(candidates: SlotCandidate[], lookup: (key: string) => string): DynamicMetricValue | null {
  for (const c of candidates) {
    const val = lookup(c.key);
    if (val !== "—") return slot(c.key, c.label, c.format, val);
  }
  return null;
}

function usedKeys(...slots: (DynamicMetricValue | null)[]): Set<string> {
  return new Set(slots.filter((s): s is DynamicMetricValue => s !== null).map((s) => s.key));
}

/**
 * Final safety net (explicit ask, Part 2): scans the already-built 8-slot
 * array for any pair where one key is a superset of another per
 * REDUNDANT_WITH. Every case in buildMetaSlots already avoids this via
 * pickSlot above (which substitutes the actual next-best candidate at
 * build time, when it still has access to that slot's own candidate
 * list) — this pass can't re-derive a substitute that late with no
 * candidate list of its own, so it blanks the redundant slot out entirely
 * (null, per Round I's "never show a slot the CSV doesn't genuinely back"
 * rule) rather than ever display two cards for the same underlying metric.
 * In practice this never fires against the cases below; it exists as a
 * structural guarantee against a future case that assigns a redundant key
 * directly instead of through pickSlot.
 */
function dedupeSlots(slots: (DynamicMetricValue | null)[]): (DynamicMetricValue | null)[] {
  const keys = slots.map((s) => s?.key);
  return slots.map((s, i) => {
    if (!s) return null;
    const isRedundant = keys.some((otherKey, j) => j !== i && otherKey && REDUNDANT_WITH[otherKey]?.includes(s.key));
    return isRedundant ? null : s;
  });
}

/** The 4 always-the-same core inputs slots 1-3 and 6 are built from — already computed by report-data.ts's existing campaign/ad-set aggregation (fmtCurrency(spend) etc.), reused as-is rather than recomputed here. */
export interface MetaSlotBaseline {
  resultLabel: string;
  costLabel: string;
  spend: string;
  reach: string;
  impressions: string;
  ctr: string;
  /** Already-formatted result count/cost-per-result — objective.ts's getGroupedResultDisplay/getSingleRowResultDisplay output, reused directly for objectives whose slot 4/5 ARE the result/cost-per-result pair (e.g. Purchases, App Installs, Page Likes, Post Engagements, and the generic fallback). */
  resultValue: string;
  cprValue: string;
}

/**
 * Builds the 7-slot DynamicMetricValue array for one Meta campaign/ad-set,
 * per the product's literal objective → slot table. Slots 1-3 and 6 never
 * change; slots 4/5/(7) are chosen by matching `baseline.resultLabel`
 * against objective.ts's own OBJECTIVE_CATALOG vocabulary (case-
 * insensitive) — a few of the product's given case labels ("MESSAGING
 * CONVERSATIONS STARTED", "UNIQUE REACH", "MOBILE APP INSTALLS", "ENGAGEMENT")
 * don't literally appear in that vocabulary; they're kept as extra case
 * labels for fidelity to the spec, alongside the real equivalent label
 * objective.ts actually produces (e.g. "MESSAGING LEADS" for the messaging
 * branch) so the mapping fires correctly against real data.
 */
export function buildMetaSlots(baseline: MetaSlotBaseline, rawRows: RawMetricRow[], currencySymbol: string): (DynamicMetricValue | null)[] {
  const hasFrequencyColumn = rawRows.some(row => Object.keys(row._raw).some(header => /^(?:ad |avg\. )?frequency$/i.test(header.trim())));
  const v = (key: string) => key === "frequency"
    ? (hasFrequencyColumn || /^(?:UNIQUE )?REACH$/i.test(baseline.resultLabel)) && parseCellNum(baseline.reach) > 0 ? `${(parseCellNum(baseline.impressions) / parseCellNum(baseline.reach)).toFixed(2)}x` : "—"
    : metaSlotValue(rawRows, key, currencySymbol);
  const resultLabel = (baseline.resultLabel || "").toUpperCase();

  let slot4: DynamicMetricValue;
  let slot5: DynamicMetricValue;
  let slot7: DynamicMetricValue | null;
  let slot8: DynamicMetricValue | null;

  switch (resultLabel) {
    case "WEBSITE SCHEDULE":
    case "WEBSITE LEADS":
    case "LEADS":
      slot4 = slot("results", baseline.resultLabel, "number", baseline.resultValue);
      slot5 = slot("cost_per_result", baseline.costLabel, "currency", baseline.cprValue);
      slot7 = pickSlot([LINK_CLICKS], usedKeys(slot4, slot5), v);
      slot8 = pickSlot([LANDING_PAGE_VIEWS], usedKeys(slot4, slot5, slot7), v);
      break;

    case "QUOTE REQUESTS":
      slot4 = slot("results", "QUOTE REQUESTS", "number", baseline.resultValue);
      slot5 = slot("cost_per_result", baseline.costLabel, "currency", baseline.cprValue);
      slot7 = pickSlot([LINK_CLICKS], usedKeys(slot4, slot5), v);
      slot8 = pickSlot([COST_PER_LINK_CLICK], usedKeys(slot4, slot5, slot7), v);
      break;

    // META FORM LEADS (on-Facebook lead forms, result_type "Leads (form)" /
    // "onsite_conversion.lead_grouped"): a dedicated "on-Facebook leads" /
    // "cost per on-facebook lead" / "cost per lead" column, when the CSV
    // actually has one, takes priority — otherwise the campaign's own
    // Results/Cost per result columns ARE the form-leads count/cost for
    // this objective, so they're reused directly (same mechanism as the
    // WEBSITE LEADS/LEADS case above), just always under the META FORM
    // LEADS/COST PER LEAD labels rather than whatever baseline.resultLabel/
    // costLabel happened to say.
    case "META FORM LEADS": {
      const dedicatedResult = firstAvailable([{ key: "meta_form_leads", label: "META FORM LEADS", format: "number" }], v);
      slot4 = dedicatedResult ? { ...dedicatedResult, value: baseline.resultValue } : slot("results", "META FORM LEADS", "number", baseline.resultValue);
      // "cost per lead" is tried second — some real InstantForms exports
      // use that literal header instead of "cost per on-facebook lead".
      const dedicatedCost = firstAvailable(
        [
          { key: "cost_per_meta_form_lead", label: "COST PER LEAD", format: "currency" },
          { key: "cost_per_lead", label: "COST PER LEAD", format: "currency" },
        ],
        v,
      );
      slot5 = dedicatedCost ? { ...dedicatedCost, value: baseline.cprValue } : slot("cost_per_result", "COST PER LEAD", "currency", baseline.cprValue);
      slot7 = pickSlot([LINK_CLICKS], usedKeys(slot4, slot5), v);
      // Meta Instant Form campaigns don't use landing pages (the lead is
      // captured on-Facebook), so LANDING PAGE VIEWS is irrelevant/
      // misleading for this objective. LINK CLICKS is the preferred slot
      // 8 pick, but it's already slot 7 above (pickSlot skips it as
      // already-used) — COST PER LINK CLICK is the fallback.
      slot8 = pickSlot([LINK_CLICKS, COST_PER_LINK_CLICK], usedKeys(slot4, slot5, slot7), v);
      break;
    }

    case "LINK CLICKS":
      slot4 = slot("link_clicks", "LINK CLICKS", "number", baseline.resultValue);
      slot5 = slot("cpc_link_click", "CPLC", "currency", baseline.cprValue);
      slot7 = pickSlot([LANDING_PAGE_VIEWS], usedKeys(slot4, slot5), v);
      // Product spec's "Link Clicks/Traffic: LANDING PAGE VIEWS" would
      // duplicate this case's own slot 7, and CLICKS (ALL) would duplicate
      // slot 4's own LINK CLICKS (Issue 1) — COST PER LPV pairs naturally
      // with slot 7's own Landing Page Views count instead.
      slot8 = pickSlot([COST_PER_LPV, CLICKS_ALL], usedKeys(slot4, slot5, slot7), v);
      break;

    // Landing Page Views campaigns — Issue 1's reported bug: CLICKS (ALL)
    // used to sit alongside LINK CLICKS here, showing two cards for
    // (near enough) the same underlying metric. Spec: AD SPEND, REACH,
    // IMPRESSIONS, LANDING PAGE VIEWS, COST PER LPV, CTR, LINK CLICKS,
    // COST PER LINK CLICK — no CLICKS (ALL).
    case "LANDING PAGE VIEWS":
      slot4 = slot("landing_page_views", "LANDING PAGE VIEWS", "number", baseline.resultValue);
      slot5 = slot("cost_per_lpv", "COST PER LPV", "currency", baseline.cprValue);
      slot7 = pickSlot([LINK_CLICKS], usedKeys(slot4, slot5), v);
      slot8 = pickSlot([COST_PER_LINK_CLICK], usedKeys(slot4, slot5, slot7), v);
      break;

    // The third card already carries the objective count. Use a distinct
    // supporting metric and keep the objective's verified cost per thousand.
    case "IMPRESSIONS":
      slot4 = slot("cpc_all", "CPC (ALL)", "currency", v("cpc_all"));
      slot5 = slot("cpm", "CPM", "currency", baseline.cprValue);
      slot7 = pickSlot([LINK_CLICKS], usedKeys(slot4, slot5), v);
      slot8 = pickSlot([COST_PER_LINK_CLICK], usedKeys(slot4, slot5, slot7), v);
      break;

    case "REACH":
    case "UNIQUE REACH":
      slot4 = slot("frequency", "FREQUENCY", "ratio", v("frequency"));
      slot5 = slot("cpm", "CPM", "currency", v("cpm"));
      slot7 = slot("cpc_all", "CPC (ALL)", "currency", v("cpc_all"));
      slot8 = slot("cost_per_1k_reached", "COST PER 1K REACHED", "currency", baseline.cprValue);
      break;

    case "VIDEO VIEWS":
    case "THRUPLAYS":
    case "2-SECOND VIDEO VIEWS":
      slot4 = slot(resultLabel === "THRUPLAYS" ? "thruplays" : resultLabel === "2-SECOND VIDEO VIEWS" ? "video_2s_plays" : "video_views", resultLabel, "number", baseline.resultValue);
      slot5 = slot(resultLabel === "2-SECOND VIDEO VIEWS" ? "cost_per_2s_video" : "cost_per_thruplay", baseline.costLabel, "currency", baseline.cprValue);
      // REDUNDANT_WITH already blocks VIDEO PLAYS from ever following
      // either VIDEO VIEWS (slot 4) or THRUPLAYS (slot 7) here.
      slot7 = pickSlot([{ key: resultLabel === "THRUPLAYS" ? "video_views" : "thruplays", label: resultLabel === "THRUPLAYS" ? "3-SECOND VIDEO VIEWS" : "THRUPLAYS", format: "number" }], usedKeys(slot4, slot5), v);
      slot8 = pickSlot([{ key: "video_p100", label: "VIDEO AT 100%", format: "number" }], usedKeys(slot4, slot5, slot7), v);
      break;

    // "MESSAGING LEADS" is objective.ts's actual resultLabel for this
    // pattern (messaging conversations started) — kept alongside the
    // product's own given case labels for spec fidelity.
    case "MESSAGING LEADS":
    case "MESSAGING / CONVERSATIONS":
    case "MESSAGING CONVERSATIONS STARTED":
    case "CONVERSATIONS":
      slot4 = slot("messaging_conversations_started", "CONVERSATIONS", "number", baseline.resultValue);
      slot5 = slot("cost_per_conversation", "COST PER CONV.", "currency", baseline.cprValue);
      slot7 = pickSlot([{ key: "new_messaging_contacts", label: "NEW CONTACTS", format: "number" }], usedKeys(slot4, slot5), v);
      slot8 = pickSlot([{ key: "messaging_contacts", label: "MESSAGING CONTACTS", format: "number" }], usedKeys(slot4, slot5, slot7), v);
      break;

    // Objective Confirmation (Part 6) — Purchases' own funnel steps (ADD TO
    // CART, then INITIATE CHECKOUT) take priority for slots 7/8 whenever
    // the CSV actually has real, non-zero data for either one; only when
    // NEITHER does the case fall back to ROAS + LANDING PAGE VIEWS instead.
    case "PURCHASES": {
      slot4 = slot("results", "PURCHASES", "number", baseline.resultValue);
      slot5 = slot("cost_per_result", "COST PER PURCHASE", "currency", baseline.cprValue);
      const hasFunnelData = v("add_to_cart") !== "—" || v("initiate_checkout") !== "—";
      if (hasFunnelData) {
        slot7 = pickSlot([{ key: "add_to_cart", label: "ADD TO CART", format: "number" }], usedKeys(slot4, slot5), v);
        slot8 = pickSlot(
          [{ key: "initiate_checkout", label: "INITIATE CHECKOUT", format: "number" }],
          usedKeys(slot4, slot5, slot7),
          v,
        );
      } else {
        slot7 = pickSlot([{ key: "results_roas", label: "ROAS", format: "ratio" }], usedKeys(slot4, slot5), v);
        slot8 = pickSlot([LANDING_PAGE_VIEWS], usedKeys(slot4, slot5, slot7), v);
      }
      break;
    }

    // Objective Confirmation (Part 6) — a campaign optimizing for Initiate
    // Checkout: slot 7 looks one funnel step earlier (ADD TO CART), slot 8
    // one step later (PURCHASES), showing where this campaign's traffic
    // actually converts further down the funnel.
    case "INITIATE CHECKOUT": {
      slot4 = slot("results", "INITIATE CHECKOUT", "number", baseline.resultValue);
      slot5 = slot("cost_per_result", "COST PER CHECKOUT", "currency", baseline.cprValue);
      slot7 = pickSlot([{ key: "add_to_cart", label: "ADD TO CART", format: "number" }], usedKeys(slot4, slot5), v);
      slot8 = pickSlot([{ key: "purchases", label: "PURCHASES", format: "number" }], usedKeys(slot4, slot5, slot7), v);
      break;
    }

    // Objective Confirmation (Part 6) — a campaign optimizing for Add To
    // Cart: slot 7 looks one funnel step later (INITIATE CHECKOUT), slot 8
    // the full-funnel outcome (PURCHASES).
    case "ADD TO CART": {
      slot4 = slot("results", "ADD TO CART", "number", baseline.resultValue);
      slot5 = slot("cost_per_result", "COST PER ADD TO CART", "currency", baseline.cprValue);
      slot7 = pickSlot([{ key: "initiate_checkout", label: "INITIATE CHECKOUT", format: "number" }], usedKeys(slot4, slot5), v);
      slot8 = pickSlot([{ key: "purchases", label: "PURCHASES", format: "number" }], usedKeys(slot4, slot5, slot7), v);
      break;
    }

    case "APP INSTALLS":
    case "MOBILE APP INSTALLS":
      slot4 = slot("results", "APP INSTALLS", "number", baseline.resultValue);
      slot5 = slot("cost_per_result", "COST PER INSTALL", "currency", baseline.cprValue);
      slot7 = pickSlot([LINK_CLICKS], usedKeys(slot4, slot5), v);
      slot8 = pickSlot([{ key: "app_events", label: "APP EVENTS", format: "number" }], usedKeys(slot4, slot5, slot7), v);
      break;

    case "PAGE LIKES":
      slot4 = slot("results", "PAGE LIKES", "number", baseline.resultValue);
      slot5 = slot("cost_per_result", "COST PER LIKE", "currency", baseline.cprValue);
      slot7 = pickSlot([{ key: "post_engagements", label: "POST ENGAGEMENTS", format: "number" }], usedKeys(slot4, slot5), v);
      // Not redundant here — LINK CLICKS isn't used anywhere else in this case.
      slot8 = pickSlot([CLICKS_ALL], usedKeys(slot4, slot5, slot7), v);
      break;

    case "POST ENGAGEMENTS":
    case "ENGAGEMENT":
      slot4 = slot("results", "POST ENGAGEMENTS", "number", baseline.resultValue);
      slot5 = slot("cost_per_result", "COST PER ENGAGEMENT", "currency", baseline.cprValue);
      slot7 = pickSlot([LINK_CLICKS], usedKeys(slot4, slot5), v);
      // CLICKS (ALL) would duplicate slot 7's own LINK CLICKS, and POST
      // ENGAGEMENTS would duplicate slot 4's own result (Issue 1) — POST
      // REACTIONS is the next most relevant engagement breakdown metric.
      slot8 = pickSlot([{ key: "post_reactions", label: "POST REACTIONS", format: "number" }], usedKeys(slot4, slot5, slot7), v);
      break;

    default:
      slot4 = slot("results", baseline.resultLabel || "RESULTS", "number", baseline.resultValue);
      slot5 = slot("cost_per_result", baseline.costLabel || "COST PER RESULT", "currency", baseline.cprValue);
      slot7 = pickSlot([LINK_CLICKS], usedKeys(slot4, slot5), v);
      // CLICKS (ALL) would duplicate slot 7's own LINK CLICKS (Issue 1).
      slot8 = pickSlot([LANDING_PAGE_VIEWS, COST_PER_LINK_CLICK], usedKeys(slot4, slot5, slot7), v);
  }

  // Thing 1 — every case above already only ever assigns keys that belong
  // to ITS OWN objective (verified case-by-case), so this never actually
  // fires today against slots 4/5/7/8 — it exists as a structural
  // guarantee against a future case change accidentally introducing a
  // forbidden card.
  return stripNeverKeys(
    dedupeSlots([
      slot("spend", "AD SPEND", "currency", baseline.spend),
      slot("reach", "REACH", "number", baseline.reach),
      slot("impressions", "IMPRESSIONS", "number", baseline.impressions),
      slot4,
      slot5,
      slot("ctr", "CTR (ALL)", "percentage", baseline.ctr),
      slot7,
      slot8,
    ]),
    objectiveKeyFor(baseline.resultLabel),
  );
}

/** Slots 1-3, 6, and 7 for a Google Ads campaign — the 5 core fields already formatted by google-report-data.ts's existing aggregation (slots 6-7 are truly fixed for Google, unlike Meta's slot 7, which every objective branch below reassigns). */
export interface GoogleSlotBaseline {
  spend: string;
  reach: string; // clicks, matching Google's own AD SPEND/CLICKS card relabeling
  impressions: string;
  ctr: string;
  cpc: string;
  results: string; // conversions, already formatted
  cpr: string; // cost per conversion, already formatted
}

/**
 * Google Ads counterpart of buildMetaSlots — slots 4/5 vary by the
 * account's own campaign type (see detect-objective.ts's
 * detectGoogleObjectiveKey, an account-wide column-presence classifier;
 * Google's pipeline has no per-campaign objective/type detection today, so
 * this applies the SAME classification to every campaign in the report,
 * matching how detectGoogleObjectiveKey already worked before this change).
 */
export function buildGoogleSlots(
  objectiveKey: GoogleObjectiveKey,
  baseline: GoogleSlotBaseline,
  rawRows: RawMetricRow[],
  currencySymbol: string,
): DynamicMetricValue[] {
  const v = (key: string) => googleSlotValue(rawRows, key, currencySymbol);

  const spec = googleObjectiveSpecForKey(objectiveKey);
  const slot4Key = spec.slot4MetricKey;
  const slot5Key = spec.slot5MetricKey;
  const slot8Key = spec.slot8MetricKey;

  const slot4 =
    slot4Key === "conversions"
      ? slot("conversions", spec.resultLabel, "number", baseline.results)
      : slot(slot4Key, spec.resultLabel, slot4Key === "conv_value" ? "currency" : "number", v(slot4Key));
  const slot5 =
    slot5Key === "cost_per_conv"
      ? slot("cost_per_conv", spec.costLabel, "currency", baseline.cpr)
      : slot(
          slot5Key,
          spec.costLabel,
          slot5Key === "roas" ? "ratio" : slot5Key.includes("rate") ? "percentage" : "currency",
          v(slot5Key),
        );
  const slot8 = slot(
    slot8Key,
    spec.slot8Label,
    slot8Key === "conv_rate" || slot8Key === "viewable_rate" ? "percentage" : slot8Key === "avg_viewable_cpm" ? "currency" : "number",
    v(slot8Key),
  );

  return [
    slot("spend", "AD SPEND", "currency", baseline.spend),
    slot("reach", "REACH", "number", baseline.reach),
    slot("impressions", "IMPRESSIONS", "number", baseline.impressions),
    slot4,
    slot5,
    slot("ctr", "CTR (ALL)", "percentage", baseline.ctr),
    slot("avg_cpc", "CPC (ALL)", "currency", baseline.cpc),
    slot8,
  ];
}

/**
 * Part 3/4 — builds slide cards from a wizard-supplied SelectedMetric[]
 * instead of the automatic per-objective assignment above (used whenever
 * report-data.ts/google-report-data.ts receive a `selectedMetrics` input).
 * `baseline` supplies the already-formatted values for the handful of keys
 * (spend/reach/impressions/ctr/results/cost_per_result/avg_cpc/...) the rest
 * of the report already computes through the existing fixed-field
 * aggregation — reused as-is here for consistency with the Combined Total
 * table/chart rather than re-derived from raw CSV rows. Any other selected
 * key (CSV-sourced, via the dictionary or Part 2's auto-catch) is aggregated
 * fresh from `rawRows` via dynamic-metrics.ts's lookupMetricValue, exactly
 * like the automatic assignment's own v()/metaSlotValue/googleSlotValue
 * helpers above.
 */
export function buildSlotsFromSelection(
  selected: SelectedMetric[],
  baseline: Partial<Record<string, string>>,
  rawRows: RawMetricRow[],
  platform: "meta" | "google",
  currencySymbol: string,
): (DynamicMetricValue | null)[] {
  return selected.map((metric) => {
    const baselineValue = baseline[metric.key];
    const value = baselineValue !== undefined ? baselineValue : lookupMetricValue(rawRows, metric, platform, currencySymbol);
    // Wizard-selected cards keep their own label even when the number is
    // missing. Returning null here used to leave the campaign template's
    // static "CPC (All)" text on physical slot 7 (fill-tags.ts only dashes
    // the value for null slots whose label is not a {{TAG}}). A dash on
    // Link clicks must still read LINK CLICKS, never CPC (All).
    return { key: metric.key, label: metric.label, format: metric.format, value, perUnitOf: metric.perUnitOf };
  });
}

/**
 * A campaign/ad-set's own objective (its {resultLabel, costLabel} pair, the
 * same shape report-data.ts's campaignObjectiveMap already carries — see
 * buildCampaignObjectiveMap) narrowed down to the two SelectedMetric keys
 * objectiveMetricKeys derives from it, for use by
 * filterMetricsForCampaignObjective below.
 */
export interface CampaignObjectiveRef {
  resultLabel: string;
  costLabel: string;
}

// "results"/"cost_per_result" are the GENERIC keys a single-objective wizard
// selection (defaultMetaSelection, not the mixed-objective
// buildMultiObjectiveSelection) uses for a campaign's own primary metric —
// baseline (see computeMetaSlideMetrics) always resolves them to THIS
// campaign's own already-objective-aware value (getGroupedResultDisplayForObjective),
// so they're safe on every campaign regardless of objective and never
// collide with a mixed-objective selection's own synthetic per-objective
// keys (which are never literally "results"/"cost_per_result" — see
// buildMultiObjectiveSelection).
const ALWAYS_SHOW_BASE_KEYS = ["spend", "reach", "impressions", "ctr", "results", "cost_per_result"];

/**
 * Part 8 — a mixed-objective account's wizard selection (built once, account
 * -wide, by buildMultiObjectiveSelection) combines EVERY detected objective's
 * own result/cost pair into one list; that combined list is wrong to show
 * unfiltered on every campaign's own slide (a website_leads campaign has no
 * business showing another campaign's META FORM LEADS card). Filters down to
 * what's actually relevant to ONE campaign's own objective:
 *  - the 4 always-show base metrics (spend/reach/impressions/ctr)
 *  - every generic secondary in SECONDARY_FILL_KEYS (link clicks, LPV,
 *    frequency, CPC, video views, etc.) — relevant to every campaign
 *    regardless of its own objective
 *  - THIS campaign's own objective-specific result/cost pair, derived via
 *    objectiveMetricKeys (the same REACH-special-cased derivation
 *    buildMultiObjectiveSelection used to build the pair in the first place)
 * Every other objective's own result/cost pair is dropped — it was never in
 * one of the categories above, so it simply never matches. If fewer than
 * `minCount` metrics survive (an unusual objective mix that barely touches
 * the CSV's own generic secondaries), pads back up with the next
 * highest-priority dropped metrics, in their original selection order.
 */
export function filterMetricsForCampaignObjective(
  metrics: SelectedMetric[],
  campaignObjective: CampaignObjectiveRef | null,
  minCount = 4,
): SelectedMetric[] {
  const { resultKey, costKey } = campaignObjective ? objectiveMetricKeys(campaignObjective.resultLabel) : { resultKey: null, costKey: null };
  const allowKeys = new Set<string>([...ALWAYS_SHOW_BASE_KEYS, ...SECONDARY_FILL_KEYS]);

  const kept: SelectedMetric[] = [];
  const dropped: SelectedMetric[] = [];
  for (const metric of metrics) {
    if (allowKeys.has(metric.key) || metric.key === resultKey || metric.key === costKey) {
      kept.push(metric);
    } else {
      dropped.push(metric);
    }
  }

  if (kept.length < minCount) {
    kept.push(...dropped.slice(0, minCount - kept.length));
  }

  return kept;
}

/**
 * Part 4 — a client-facing slide should never show a card with "—" as its
 * value UNLESS that card is the base metrics (spend/reach/impressions/ctr)
 * or this campaign's own primary objective pair (e.g. META FORM LEADS /
 * COST PER LEAD) — those six are never dropped or replaced, regardless of
 * their value: a genuinely zero/missing value for one of them shows as a
 * dash in its own fixed slot 1-6 position (never silently swapped for an
 * unrelated metric, and never compacted away — Fix 1: a real bug report
 * where a campaign's own COST PER LEAD showed a dash for a zero-lead week,
 * and redistributeCardSlots replaced it with an unrelated secondary metric
 * instead of just showing the dash).
 *
 * Only the REMAINING slots — in practice slots 7/8, the generic secondary
 * picks (link clicks, landing page views, frequency, etc.) — are subject to
 * redistribution: buildSlotsFromSelection already nulls out a slot with no
 * real data for this specific campaign, which fill-tags.ts dashes out — but
 * that leaves a gap at that slot's own position. This compacts the real
 * (non-null) secondary cards forward to fill the grid with no gaps and, if
 * fewer than `minCount` cards survive in total (base/primary + secondaries),
 * pads the secondary pool back up with the next highest-priority
 * CSV-detected metric NOT already in this slide that also turns out to have
 * real, non-zero data for THIS campaign — checked for real here (unlike the
 * presence-only checks available back at wizard-selection time), by
 * resolving each candidate through the same baseline-then-raw-row lookup
 * buildSlotsFromSelection itself uses.
 *
 * Returns the base/primary six (dash-filled where needed) followed by the
 * compacted secondary cards — never longer than `maxCount`, and never
 * padded with trailing nulls beyond what actually has data (fill-tags.ts
 * already treats a short array's missing trailing indices exactly like an
 * explicit null slot, so there's no need to pad it back out).
 */
export function redistributeCardSlots(
  slots: (DynamicMetricValue | null)[],
  selected: SelectedMetric[],
  campaignObjective: CampaignObjectiveRef | null,
  usedKeys: Set<string>,
  candidatePool: AvailableMetric[],
  baseline: Partial<Record<string, string>>,
  rawRows: RawMetricRow[],
  platform: "meta" | "google",
  currencySymbol: string,
  minCount = 4,
  maxCount = 8,
): DynamicMetricValue[] {
  const { resultKey, costKey } = campaignObjective ? objectiveMetricKeys(campaignObjective.resultLabel) : { resultKey: null, costKey: null };
  const objectiveKey = campaignObjective ? slugifyObjectiveKey(campaignObjective.resultLabel) : "";
  // Bug fix — objectiveMetricKeys mechanically slugifies the whole
  // resultLabel to build resultKey/costKey, which only ever matches
  // defaultMetaSelection's own generic "results"/"cost_per_result" pair or
  // a dedicated metric whose real dictionary key happens to equal that
  // slugified form (LINK CLICKS, VIDEO VIEWS). For a few objectives,
  // defaultMetaSelection picks a REAL dedicated column whose key differs
  // from the synthetic one: META FORM LEADS' cost is "cost_per_meta_form_lead"
  // (singular, meta-dictionary.ts) or "cost_per_lead" depending on which
  // CSV column is present, never costKey's own "cost_per_meta_form_leads"
  // (plural, inherited from resultLabel's own trailing "S" — see
  // slot-assignment.test.ts's filterMetricsForCampaignObjective suite for
  // the same distinction documented on the OTHER selection path); REACH's
  // real slot 4 is "frequency", not costKey's "cost_per_1k_reached";
  // LANDING PAGE VIEWS' is "cost_per_lpv", not "cost_per_landing_page_views";
  // MESSAGING LEADS/MESSAGING CONVERSATIONS STARTED/CONVERSATIONS' is
  // "messaging_conversations_started"/"cost_per_conversation" regardless of
  // which of those three labels this campaign resolved to. Without this,
  // redistributeCardSlots fails to recognize the primary pair's own key and
  // treats it as an ordinary secondary — compacting it away or replacing it
  // with an unrelated candidate instead of showing it (or its dash).
  //
  // Deliberately objective-conditional (looked up by this campaign's own
  // objectiveKey), not added as flat unconditional strings: "frequency" and
  // "cost_per_lpv" are also valid SECONDARY_FILL_KEYS candidates for OTHER
  // objectives' slots 7/8, which must stay compactable/droppable there —
  // protecting them globally would make them permanently sticky on every
  // campaign, not just Reach/Landing-Page-Views ones.
  const extraResultKeys: Record<string, string[]> = {
    messaging: ["messaging_conversations_started"],
    messaging_leads: ["messaging_conversations_started"],
    messaging_conversations_started: ["messaging_conversations_started"],
    conversations: ["messaging_conversations_started"],
  };
  const extraCostKeys: Record<string, string[]> = {
    meta_form_leads: ["cost_per_meta_form_lead", "cost_per_lead"],
    reach: ["frequency"],
    unique_reach: ["frequency"],
    landing_page_views: ["cost_per_lpv"],
    messaging: ["cost_per_conversation"],
    messaging_leads: ["cost_per_conversation"],
    messaging_conversations_started: ["cost_per_conversation"],
    conversations: ["cost_per_conversation"],
  };
  // Each group is tried in order, first match wins — "results"/
  // "cost_per_result" is the single-objective selection's own literal key
  // for its primary pair; resultKey/costKey is the mixed-objective
  // selection's synthetic per-objective key for the same pair (see
  // objectiveMetricKeys) — a given campaign's selection only ever uses one
  // form or the other, never both.
  const protectedKeyGroups: string[][] = [
    ["spend"],
    ["reach"],
    ["impressions"],
    [resultKey, "results", ...(extraResultKeys[objectiveKey] ?? [])].filter((k): k is string => !!k),
    [costKey, "cost_per_result", ...(extraCostKeys[objectiveKey] ?? [])].filter((k): k is string => !!k),
    ["ctr"],
  ];

  const byKey = new Map<string, { slot: DynamicMetricValue | null; meta: SelectedMetric }>();
  selected.forEach((meta, i) => byKey.set(meta.key, { slot: slots[i] ?? null, meta }));

  const protectedSlots: DynamicMetricValue[] = [];
  for (const group of protectedKeyGroups) {
    const matchKey = group.find((k) => byKey.has(k));
    if (!matchKey) continue;
    const entry = byKey.get(matchKey)!;
    byKey.delete(matchKey);
    protectedSlots.push(
      entry.slot ?? { key: entry.meta.key, label: entry.meta.label, format: entry.meta.format, value: "—", perUnitOf: entry.meta.perUnitOf },
    );
  }

  // Everything left (in practice slots 7/8's own secondary candidates) is
  // the only pool ever compacted/backfilled.
  const compacted = [...byKey.values()].filter((e) => e.slot !== null).map((e) => e.slot as DynamicMetricValue);
  const remainingMinCount = Math.max(0, minCount - protectedSlots.length);

  if (compacted.length < remainingMinCount) {
    const candidates = [...candidatePool].filter((m) => !usedKeys.has(m.key)).sort((a, b) => b.priority - a.priority);
    for (const candidate of candidates) {
      if (compacted.length >= remainingMinCount) break;
      usedKeys.add(candidate.key);
      const [resolved] = buildSlotsFromSelection([candidate], baseline, rawRows, platform, currencySymbol);
      if (resolved && resolved.value !== "—") compacted.push(resolved);
    }
  }

  return [...protectedSlots, ...compacted].slice(0, maxCount);
}
