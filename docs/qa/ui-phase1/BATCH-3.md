# Batch 3 — titles and interface language

Baseline `4490093b` on the local audit branch. This closes findings 02, 05, 07, 08 and 09 in the [audit](UI-UX-AUDIT.md).

| Area | Before | After |
|---|---|---|
| Browser tabs | 21 of 50 checked URLs inherited the homepage title, including redirects and Reports query variants. Six repeated the brand. | 43 tab titles changed. All 50 destinations have a description, a single visible page heading and one NextReport suffix. The 50 checks extend the original 48 with new-report and search variants. |
| Report navigation | Multiple tabs used one title. | Report Desk, Report library, Automate reports, Review drafts and New report each have their own title. The same rule handles older links and filtered views. Workspace titles use static labels. Shared report titles retain the configured report branding. |
| Drive | Shared Google Drive | Default Google Drive account or Client-specific Google Drive account. File permissions and folder access are separate from which account saves a report. |
| Website entry | An unrelated ad platform notice led to Meta. A missing date range gave no page heading. | The legacy address offers GA4 and Search Console. The builder retains validation, a heading, a valid dashboard return link when present and both website dashboards otherwise. |
| Report creation | Maintenance task, metric chips and Continue to generate | Report task, metric selection guidance and Continue to review. The schedule page names the manual send action. |
| Other copy | Generic performance descriptions, internal notes in examples and stale appearance documentation | Source-specific metrics, clearer Compass and Content Coach instructions, explicitly hypothetical examples and the current unified light default. |

## Verification

- Local production build with Next.js and webpack, TypeScript, ESLint with zero warnings allowed, and Git whitespace checks passed.
- 283 targeted tests passed in 34 files. Includes 14 new assertions by case for view selection, wizard metadata and the legacy website route. Existing tests cover account scope, link sharing, branding, scheduled workflow, archives, report history, dashboard navigation and SEO.
- Chromium used local synthetic fixtures. All 50 desktop route and query checks returned HTTP 200 after redirects. No page exceptions or horizontal overflow were observed. The 18 selected mobile pages also fit at 390px. The email verification page explicitly excludes indexing and link following.
- At 320px both fallback pages opened both website dashboards for the original client. A supplied dashboard return URL was preserved. Three client-side report tab changes updated the browser title.
- The Meta wizard browser script passed 24 scenarios with synthetic responses at 320, 390 and 1440px in both themes. Each covered a retry, campaigns, objectives, metrics and arrival at review. No report was generated or sent.
- Review files outside Git include paired desktop light and mobile dark screenshots on 15 screens and a CSV of the 50 browser comparisons.

## Resume

Batch 4 still needs signed-in admin and saved, archived and shared report fixtures plus full export and delivery checks. Connected dashboard states, additional browser engines, devices and full release checks remain in the later batches. This pass focused on English UI copy. No production connections, permission changes, deployment or remote push were needed.
