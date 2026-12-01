# Account settings UI

Keep `/account` consistent across fresh, connected and agency-branded accounts, in both themes.

- Use one outer card per settings section, with a subtle border/accent and consistent spacing. Forms inside a card do not add another outer card.
- Section headings are 18px, subsection headings 16px, body/field/primary-action text 14px, and supporting/status text 13px.
- Main actions sit on the left. Put supporting instructions beneath the action rather than pushing it to the opposite edge. Identity-row secondary controls may sit beside the connection.
- Primary actions share height (44px), padding, corner radius (10px) and centered labels. Keep connection controls as the approved compact pills; green denotes connected/configured state or the existing Load action treatment.
- Inputs/selects share height, font, corner radius and keyboard focus. Textareas and file inputs can be taller. Associate labels with their fields.
- Keep built-in template choices as compact swatch/radio rows, followed by the custom upload form. Pair short upload fields on desktop and stack them on mobile; avoid full-slide preview cards and oversized turnaround callouts. Template defaults and review semantics are unchanged.
- A failed disconnect must leave the connection displayed and show a readable error. Failed saves must release the busy state so users can retry.

Check full-page fresh/connected/agency states at desktop and mobile sizes, plus network failure/retry feedback. Use safe fixtures; do not change live credentials or submit real notifications during visual review.
