# Phase 1 coverage · d60104ad

The table records the original baseline. [Batch 4](BATCH-4.md) added local Chromium coverage for the final ten routes, bringing initial route checks to 55 of 55. Functional coverage varies by route. [Batch 5](BATCH-5.md) adds connected fixture coverage for Compass and all five Performance routes, including Content Coach.

55 page routes. The 48 measured entries represent 45 routes and three extra Reports views. A redirect counts as an entry, never as an independent feature pass.

R = Chromium rendered with a layout probe, not a functional or visual sign-off. DL/DD use 1440×900 and ML/MD use 390×844. S = touch emulation at 320×568 with system dark. A = targeted desktop axe scan in both appearances. A! = findings. Dashes are untested. All tablet, Firefox, WebKit, physical-device and interactive acceptance checks remain open unless explicitly described in the audit.

|Entry|DL|DD|ML|MD|320|Tablet|A11y|State / next check|
|---|---|---|---|---|---|---|---|---|
|`/`|R|R|R|R|S|—|A|Initial view|
|`/about`|R|R|R|R|—|—|—|Initial view|
|`/account`|R|R|R|R|S|—|A|Synthetic account|
|`/admin/login`|R|R|R|R|—|—|—|Form only|
|`/billing`|R|R|R|R|—|—|A|Paid fixture, no checkout|
|`/book-demo`|R|R|R|R|S|—|—|Initial view|
|`/case-studies`|R|R|R|R|—|—|—|Initial view|
|`/clients`|R|R|R|R|S|—|A|Initial view|
|`/clients/[id]`|R|R|R|R|S|—|A|Initial view|
|`/clients/[id]/edit`|R|R|R|R|—|—|—|Redirect or canonical path|
|`/clients/[id]/reminders`|R|R|R|R|—|—|—|Redirect or canonical path|
|`/clients/[id]/reports`|R|R|R|R|—|—|—|Redirect or canonical path|
|`/clients/[id]/reports/new`|R|R|R|R|S|—|A!|Import only here. See separate fixture suite|
|`/clients/[id]/reports/performance/new`|R|R|R|R|—|—|—|Missing dates fallback, no h1|
|`/clients/[id]/reports/website/new`|R|R|R|R|—|—|A!|Deferred launch notice|
|`/clients/[id]/schedules`|R|R|R|R|—|—|—|Redirect or canonical path|
|`/clients/new`|R|R|R|R|—|—|—|Initial view|
|`/compass`|R|R|R|R|S|—|A|No saved data|
|`/contact`|R|R|R|R|S|—|—|Initial view|
|`/dashboard`|R|R|R|R|—|—|—|Redirect or canonical path|
|`/data-deletion`|R|R|R|R|—|—|—|Initial view|
|`/download`|R|R|R|R|—|—|—|Redirect or canonical path|
|`/feedback`|R|R|R|R|—|—|—|Initial view|
|`/forgot-password`|R|R|R|R|—|—|—|Initial view|
|`/help/download`|R|R|R|R|S|—|—|Initial view|
|`/help/metrics`|R|R|R|R|—|—|—|Initial view|
|`/help/objectives`|R|R|R|R|—|—|—|Initial view|
|`/how-it-works`|R|R|R|R|S|—|—|Initial view|
|`/light-preview`|R|R|R|R|—|—|—|Redirect or canonical path|
|`/login`|R|R|R|R|S|—|A!|Initial view|
|`/performance/google-analytics`|R|R|R|R|S|—|A|No connected property|
|`/performance/meta-ads`|R|R|R|R|S|—|A|No connected account|
|`/performance/revenue`|R|R|R|R|—|—|—|Unconnected|
|`/performance/search-console`|R|R|R|R|—|—|A|No connected site|
|`/performance/social`|R|R|R|R|S|—|A|Unconnected. Coach needs linked page|
|`/pricing`|R|R|R|R|S|—|A!|Initial view|
|`/privacy`|R|R|R|R|—|—|—|Initial view|
|`/refer`|R|R|R|R|—|—|—|Initial view|
|`/reports`|R|R|R|R|S|—|A!|Expanded form fails contrast|
|`/reports/automation/[clientName]`|R|R|R|R|S|—|A|Client setup, no drafts|
|`/reports?tab=automation`|R|R|R|R|—|—|A|Initial view|
|`/reports?tab=library`|R|R|R|R|S|—|A|Empty library|
|`/reports?tab=scheduled`|R|R|R|R|—|—|—|No scheduled runs|
|`/reset-password`|R|R|R|R|—|—|—|Missing token|
|`/signup`|R|R|R|R|—|—|—|Initial view|
|`/support`|R|R|R|R|—|—|—|Initial view|
|`/terms`|R|R|R|R|—|—|—|Initial view|
|`/verify-email`|R|R|R|R|—|—|—|Missing token|
|`/admin`|—|—|—|—|—|—|—|Admin fixture needed|
|`/admin/metrics`|—|—|—|—|—|—|—|Admin fixture needed|
|`/admin/subscriptions`|—|—|—|—|—|—|—|Admin fixture needed|
|`/admin/support`|—|—|—|—|—|—|—|Admin fixture needed|
|`/admin/templates`|—|—|—|—|—|—|—|Admin fixture needed|
|`/clients/[id]/reports/[reportId]/copy`|—|—|—|—|—|—|—|Synthetic report, archive or share token needed|
|`/clients/[id]/reports/[reportId]/view`|—|—|—|—|—|—|—|Synthetic report, archive or share token needed|
|`/r/[token]`|—|—|—|—|—|—|—|Synthetic report, archive or share token needed|
|`/r/a/[token]`|—|—|—|—|—|—|—|Synthetic report, archive or share token needed|
|`/reports/archives/[id]`|—|—|—|—|—|—|—|Synthetic report, archive or share token needed|
