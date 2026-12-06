# Workspace CTA navigation

| Action | Destination | Update behavior |
| --- | --- | --- |
| Generate report, open performance, automate reporting | Same tab | Normal page navigation |
| Add client, client settings, account settings, reminders | Same tab | Save in place; normal page navigation |
| Add/reconnect a Facebook profile or other provider login | New tab | Refresh connection readers and server props after completion |
| Manage connections/templates/branding while building a report | New tab | Preserve the report draft; existing readers update after saved changes |
| Ads Manager, Google dashboards, social content, external guides/support | New tab | No automatic dashboard refresh |
| View a generated report or presentation | New tab | Keep the report workspace available |
| Download/export | Browser download | Keep current page |
| Refresh, save, disconnect, unlink, delete | In place | Update after success; never open a new tab |

Connection authorization links use `noopener noreferrer`. The authenticated
workspace bridge scopes completion signals by viewer ID and sends only an opaque
event ID through storage/BroadcastChannel. Duplicate signals are ignored. It
refreshes connection-specific readers without reloading the document, preserving
unrelated form state. Ordinary focus does nothing; a connection initiated in this
tab permits one fallback check on return if completion messaging was unavailable.
Social connections retain their dedicated viewer-scoped completion handler.
