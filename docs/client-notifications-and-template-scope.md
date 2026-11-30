# Client destinations and report-template scope

## Profiles

Account settings keeps one shared Meta profile and one shared Google Drive profile.
The new “Use another … for a client” actions lead to My Clients. In the relevant
client's settings, authorize that client's profile; its override replaces the shared
grant only for that client. Repeating this across clients supports different Meta or
Drive logins under the same subscription. These actions do not replace a shared
profile or provide a central catalogue of reusable OAuth logins.

## Notifications

Account webhooks are defaults. Each client can enable separate destinations:

- Override off: inherit Account defaults.
- Override on: send only to this client's saved Slack/automation destinations.
- An empty override URL turns that destination off; it never falls back to Account.
- Both override URLs blank: no Slack or automation notification for this client.
- Returning to defaults clears saved override URLs.

After report completion Slack receives a summary and report link. Zapier/Make
receives a `report.generated` JSON event; the customer's Zap/scenario determines
subsequent actions. This is not a file upload or an automatic connection to every
Slack workspace/Zapier account. Webhook URLs identify destinations across any
workspaces/accounts that the user configures. Drafts requiring approval remain
suppressed; this does not add an approval-time notification.

Generation workers and the website report route now await a bounded delivery
attempt (8 seconds per destination, parallel sends) rather than discarding an
unfinished promise at request termination. Failures are logged and do not invalidate
report generation. This remains best-effort delivery: no durable retry queue,
delivery receipt UI, or exactly-once guarantee is implemented. Live endpoints were
not contacted during testing.

Implementation adds three Client fields and an additive migration. Defaults preserve
existing account-wide routing. A client-owned PATCH endpoint validates destinations
and enforces ownership again on the update. Migration SQL is committed, but no
production migration was applied in this task. The validator also accepts null when
a destination is cleared, matching the existing UI request format.

## Templates: present capability and missing capability

Managed source-deck intake, staff conversion review and publication are now available;
see [Managed template conversion](managed-template-conversion.md). The base-styling
constraints below still apply to mapped output and the advanced self-service option.
Original source submissions are separate and are never used directly for generation.

The current feature is custom styling of a NextReport base, not arbitrary deck
conversion. The simplified UI removes the customization disclosure and explains
this directly. Base downloads remain necessary to make the existing upload feature
work. Validation keeps placeholder text, slide structure and data geometry intact;
users can change artwork and colors. Approved templates apply to PPTX and Slides;
browser reports retain their responsive layout.

An agency's existing report deck cannot be turned into a correct data-driven report
by merely uploading it. A conversion workflow would need to:

1. Inspect the uploaded deck and identify its cover, campaign, ad-set, overview,
   chart, AI-summary and abbreviation layouts.
2. Map each data field, repeated table, chart source and text region to a supported
   report model; identify required layouts missing from the deck.
3. Define overflow rules for campaign/ad-set counts, long names, metric units and
   multi-period reports while preserving the agency design.
4. Render representative reports, reconcile every number and check text/table/chart
   fit, including Slides conversion.
5. Let the user review and approve a versioned converted template per client.

That conversion/mapping editor is not implemented. This change deliberately keeps
strict validation rather than accepting incompatible decks and producing broken
reports. It does not claim arbitrary template support.

## Verification

Client destination tests cover owner checks, client-only updates, blank/off/default
behavior, shared/client routing isolation, draft suppression, Slack/JSON event content
and failed webhook attempts. Generation and scheduler tests cover the awaited paths.
Desktop/mobile fixtures verify inherited/custom/off saves, scoped endpoints, profile
links, template copy and no horizontal overflow. Provider and webhook operations are
mocked; no real Slack messages or automation events were sent.
