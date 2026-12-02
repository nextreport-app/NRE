# Wizard headings and compact metrics

Base: main `3028a568` after PR960.

All four ad-report wizard stages now share an icon heading panel, with blue, purple, and teal accents, subtle background shading, and a shaded progress row. The client identity panel has a stronger blue tint. Existing wording, navigation, report data, and destinations are preserved.

Selected metric controls use compact rectangular chips with lightly rounded corners instead of large pills. Objective labels have stronger blue fill, border, and weight. The existing campaign-card design and final-screen actions remain.

Validation: 14 metric component tests passed. API and CSV wizard browser checks covered import, campaigns, metrics (add/remove), review, and ready screens at desktop/mobile widths in both themes using synthetic data and mocked backend/provider responses. No real reports or messages were sent. Screenshots were reviewed for heading hierarchy and metric density. Targeted ESLint reported no errors (one pre-existing hook-dependency warning). Production compile and TypeScript passed; see build log for full completion.
