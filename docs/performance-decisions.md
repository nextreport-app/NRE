# Performance decisions

The dashboard decision panel turns comparisons into evidence, a possible explanation,
checks, one proposed experiment, and an evaluation plan. It runs locally on already
loaded data; it makes no provider requests or campaign changes and sends no data to
an AI service. It is a screening tool, not causal diagnosis or a significance test.

Meta recommendations retain each objective and use objective-specific results.
Comparison windows must be equal and non-overlapping. Changed result definitions,
weak samples, unavailable value data, impossible ratios and stale snapshots block
relevant recommendations. Volume growth from extra spend is not treated as better
unit economics. Purchase ROAS can block expansion, but is not profit. Website
attributed results divided by landing-page views are not a cohort conversion rate.
Targets describe current configuration; historical targets are not available.

GA4 uses its native session key-event rate. Search Console suggestions require
minimum clicks and impressions and account for lower average position being better.
Social uses only the selected all/organic/paid overview mode and calls out lifetime/media
age limitations. Aggregate comparisons cannot identify an individual page, query,
audience, creative or broken form without investigation.

The optional Meta funnel playbook adapts TOF/MOF/BOF ideas into experiments. Audience
windows and ad counts are examples, subject to eligibility, consent, available
volume and business economics. It does not claim to detect missing campaign stages.

Saved test briefs live only in this browser, scoped by account/property and dates.
They are bookmarks, not a server experiment registry or automatic measurement.
The separate [experiment workflow](performance-experiments.md) now persists
confirmed plans and user-entered business outcomes. It does not automatically
measure causality. Follow-up work should connect authenticated CRM outcomes and
cohort-aware funnel data before issuing automatic optimization instructions.
