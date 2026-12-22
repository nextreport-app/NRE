/**
 * Public positioning copy — homepage, about, wizard, and launch pages.
 * Keep Meta CSV v1 claims aligned with /help/download.
 */

/** Bottom-of-page and how-it-works closing CTA headline. */
export const MARKETING_TRY_CTA_HEADLINE = "Try NextReport now.";

/** Homepage hero — one line (Cursor-style). */
export const PRODUCT_HERO_HEADLINE = "Branded client reporting for agencies in minutes.";

/** Hero / homepage — time → money (no geo-specific rates). */
export const SPECIALIST_TIME_SAVINGS_LINE =
  "Every automated report saves about 15–25 minutes of specialist time. At typical agency billing rates, that adds up to meaningful capacity each month — not just a shorter Friday.";

export const PRODUCT_ELEVATOR_PITCH =
  "NextReport helps agencies and freelancers create branded Meta reports, organise reporting dates, understand performance with Compass and optional daily briefings, and plan content experiments with Content Coach. Review your work, then share PowerPoint, Slides or a browser link.";

export const PRODUCT_DIFFERENTIATOR_LINE =
  "Connect Meta Ads or upload the export you already pull from Ads Manager; get the deck you would have built by hand — with AI summary — in minutes.";

export const META_V1_PROMISE_HEADLINE = "What’s live today (Meta Ads)";

export const META_V1_PROMISE_BULLETS = [
  "Live now: Meta Ads — weekly, monthly, compare, daily and audience breakdown reports from read-only API sync or a day-wise CSV.",
  "CSV option: export day-wise data from Meta Ads Manager with the columns and export level shown for your report type.",
  "API sync fetches the dates your report needs. CSV exports should cover your selected period with Day breakdown.",
  "Objectives auto-detected from your imported data; confirm in the wizard when needed.",
  "Both import methods use the same calculation engine; totals should match Ads Manager for the same dates and export level.",
] as const;

export const REFERRAL_PROGRAM_LINE =
  "Refer another agency: when they subscribe, you both get one free month on your next renewal.";

export const WHATSAPP_COMMUNITY_LINE =
  "Indian agencies: chat with us on WhatsApp for setup help, reporting tips, and early feature news.";

/** About page — proof block (team voice, no individual backstory). */
export const ABOUT_OPERATIONS_PROOF = {
  headline: "Built with agency operators in the loop",
  body:
    "We build around the jobs agencies repeat: prepare a clear report, send it on time, check performance and decide what to try next. We use automated checks and anonymized reporting examples to verify calculations, while keeping review and publishing decisions with the account owner.",
  stats: ["Read-only Meta access", "Reviewed reports and saved evidence", "Support from a small product team"],
} as const;
