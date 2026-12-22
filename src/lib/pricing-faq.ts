/** Pricing page FAQ — keep in sync with product (platforms, wizard, billing). */
export const PRICING_FAQS = [
  {
    q: "Which platforms are live today?",
    a: "Meta Ads reporting is live through CSV upload or read-only Meta API sync, included in every plan. Generate weekly, monthly, compare, daily and age, placement, location or platform breakdown reports. Google Ads and TikTok Ads reporting are coming soon. Creative reporting remains Beta.",
  },
  {
    q: "Is there really no credit card required for the free trial?",
    a: "Correct. Sign up and get 7 days to try reporting with up to 3 clients and 10 generated reports with no payment details required. You only need to subscribe when your trial ends and you want to continue.",
  },
  {
    q: "What's the difference between Freelancer, Agency and Agency Plus?",
    a: "All three plans include unlimited report generation subject to fair use and generation concurrency safeguards, Meta CSV upload and API sync, white-label options, Reporting Desk and recurring routines, reviewed email delivery, Meta performance and budget monitoring, GA4 and Search Console dashboards, Compass in Beta with optional daily owner briefings, Facebook/Instagram Social Stats, Content Coach in Beta, scheduled drafts and Slack/Zapier webhooks. Freelancer supports up to 10 client workspaces, Agency up to 50, and Agency Plus up to 100. All three are available through self-service checkout. Priority email support is included on Agency and Agency Plus. Contact us for more than 100 clients.",
  },
  {
    q: "What is Compass, and can I receive a daily briefing?",
    a: "Compass is our performance assistant in Beta, included in every paid plan. Ask about improvements, concerns and next checks using available Meta Ads, GA4 and Search Console data, with supporting figures and source dates. Enable a daily briefing for each client, choose the time, timezone and a 7- or 30-day period, and receive it at your verified account email. Delivery is off by default and can be paused anytime. Eligible connected sources refresh when needed; missing or stale data is labelled. These emails go to you, not your clients. Compass does not change campaigns or verify revenue or profit.",
  },
  {
    q: "Do you charge my card automatically each month?",
    a: "Recurring subscriptions renew each billing period through Razorpay until you cancel from Billing. A one-time checkout purchases only the displayed month or year and does not renew automatically. Cancellation stops future renewal; already paid access lasts until the paid-through date. We never store your card on our servers. Cancel anytime.",
  },
  {
    q: "What happens when my trial ends?",
    a: "You will see a prompt to subscribe. If you choose not to subscribe, you cannot generate new reports, but your account and clients remain accessible; generated reports remain available only within your selected retention window.",
  },
  {
    q: "Can I switch plans later?",
    a: "Yes. Review your plan from Billing. For launch, contact support for a paid-plan change so you are not charged twice. New subscriptions and renewals apply their stated active-client limits.",
  },
  {
    q: "Can I connect ad platforms directly instead of uploading a CSV?",
    a: "Yes. Connect Meta Ads in Account Settings, then choose API sync in the report wizard and select an ad account. API sync uses read-only access and follows the same report setup and calculations as CSV upload. You can switch methods at any time.",
  },
  {
    q: "Can I white-label reports for my clients?",
    a: "Yes — included on the free trial and all three paid plans. In Account settings, show NextReport (default), replace it with your agency name on shared links and client emails, or hide third-party branding entirely.",
  },
  {
    q: "What currencies do you support?",
    a: "INR and USD pricing. Razorpay checkout supports UPI, cards, and net banking in India; international cards for USD.",
  },
  {
    q: "Are reports unlimited, and how long are they stored?",
    a: "Paid plans have no monthly report quota. One report generates at a time per account, and shared capacity may temporarily ask you to retry. Each report supports up to 50 campaign/ad-set detail slides and day-wise CSVs up to 32 MB when lossless compression fits the 4 MB request limit; otherwise export a shorter range. Technical upload/sync limits are 20 per day during trial and 100 per day on paid plans; contact us for bulk needs. The trial includes 10 reports. Report storage defaults to 7 days; download reports you need to keep. Automated bulk generation, account resale and sharing one workspace across unrelated agencies are not included. Contact us for high-volume use.",
  },
  {
    q: "Will scheduled reports be sent without my review?",
    a: "No. Scheduling uses a connected Meta account to prepare daily, weekly, fortnightly or monthly drafts. Review and approve the exact content in your Report inbox, then explicitly send it. Preparation uses your normal report allowance and capacity limits; saving a schedule does not bypass them. Scheduled preparation times can vary with provider and worker availability.",
  },
  {
    q: "Do budget warnings stop my campaigns from overspending?",
    a: "No. Monitoring compares Meta spend with the monthly budget you enter, excluding tax, and flags projected over- or underspend. Review the latest check time, enable background monitoring and choose your warning-email preferences. This is not a real-time spend cap: make any campaign or budget changes in Ads Manager.",
  },
  {
    q: "Can I use my agency’s existing PowerPoint template?",
    a: "Compatible agency design upload is in Beta. Restyle the supplied Dark or Light starter, upload it, review a sample, approve it and assign it to a client. You can also submit an existing PowerPoint for staff-assisted conversion. It needs adaptation to the supported structure and a reviewed sample before use; automatic conversion of every layout is not supported.",
  },
  {
    q: "Are Google Ads and TikTok Ads reporting available?",
    a: "Meta Ads reporting and the GA4 and Search Console dashboards are available now. Google Ads and TikTok Ads reporting are coming soon. Google sign-in and Google Slides export remain available for your Meta reports.",
  },
  {
    q: "How does Reporting Desk help me keep client reports on time?",
    a: "See overdue, due-today and upcoming reports in one list. Set weekly, fortnightly, monthly or custom routines, with different routines for the same client when needed. A confirmed send advances the matching routine. If you sent outside NextReport, record it explicitly; eligible manual completions can be undone. Copying a link or downloading a file does not mark a report sent.",
  },
  {
    q: "What can I see in Facebook and Instagram Social Stats?",
    a: "Connect managed Facebook Pages and linked Instagram professional accounts to compare supported activity metrics and explore posts, reels and available Stories. Add themes to organise content. Data depends on account eligibility, Meta permissions and available metrics; personal accounts and historical Stories are not supported.",
  },
  {
    q: "What does Content Coach do, and is it automatic?",
    a: "Content Coach is in Beta. It uses comparable content to suggest a focused test and can help draft a hook, caption, content steps and call to action. Save the plan, publish on Meta yourself and link the post. Coach attempts metric capture during the review window, preserves a suitable measurement and shows in-app reminders. Owner email reminders are optional and off by default. You confirm the final review. Missing evidence can mean an inconclusive result; observed differences are not proof of cause or guaranteed growth.",
  },
  {
    q: "Are preserved report copies stored forever?",
    a: "No. A preserved copy keeps the reviewed report version so later edits do not change it. Copies expire under the selected retention policy and plan limits, and owners can disable their share links. Download files you need to keep longer. Email acceptance is shown separately from confirmed inbox delivery; open tracking is not included.",
  },
  {
    q: "Is my data secure?",
    a: "Reports and uploads are stored on encrypted infrastructure. We do not sell client data. See our Privacy Policy for retention and deletion.",
  },
];
