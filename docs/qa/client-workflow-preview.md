# My Clients workflow refinement

The existing two-column white-card layout now includes counted filters for All clients, Reports due (overdue/today/within configured reminder lead time), Automation active, and Connection issues. Only connections requiring reconnection count as issues; optional integrations never linked do not. Counts reflect the full list; search and the selected filter apply together. The default sort is next enabled report reminder, with unscheduled clients after reminders; name and recently-added sorting remain available. Filter and sort changes reset pagination.

Cards use quieter Settings links, clickable connection badges with section anchors, last-report/last-sent metadata, next automated draft date in schedule timezone, an active-automation indicator, and highlighted due reminders. Generate report stays primary. Meta performance describes its actual destination, and enabled schedules switch the automation action to Manage automation. Scheduling-entry mode retains its primary automation workflow. CSV report generation stays accessible when Meta requires reconnection.

No campaign, report generation, scheduling or reminder logic changed. No live records, email sends or OAuth operations were used for validation.

Validation:
- Existing API suite: 488 tests passed.
- Targeted client filters and card summary: 11 tests passed, including paused reminders, timezone-aware due reminders, and optional versus broken connections.
- Workspace SSR visual fixture passed.
- TypeScript and targeted lint passed.
- Mocked browser: eight cases across 320/390/768/1440px and light/dark themes; verified filters/counts, search/reset, sort, pagination reset, deep links, automation labels, no overflow or runtime exceptions.
- Production webpack build passed.
