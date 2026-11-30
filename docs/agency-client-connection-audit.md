# Agency and freelancer connection workflow audit

## Outcome

Individual-owner, multi-client connections exist. Shared agency/team access does not.
The present app cannot give Mohit and Rohit separate NextReport logins with selected
clients under one agency subscription. No UI rearrangement can provide that feature.

The schema has `Client.userId` ownership and one encrypted `ClientProviderConnection`
per `(clientId, provider)`. It has no workspace, membership, invitation, role or client
assignment model. Client APIs enforce the signed-in owner's ID. These guards must
remain in place until a complete team authorization model replaces them.

## Correct scope

| Setting | Location | Meaning |
| --- | --- | --- |
| NextReport identity and billing | Account | Product login and subscription; independent of provider email addresses |
| Shared Meta profile | Account | Optional reusable OAuth grant for clients without a Meta override |
| Meta profile and ad account | Client | OAuth identity plus explicit client ad-account binding, needed for API sync, not CSV |
| Shared Drive profile | Account | One authorized Drive identity may serve many client folders |
| Different Drive profile | Client | Overrides shared Drive only for this client |
| Report destination folder | Client/report-ready | Per-client remembered folder; authorization checked when saving |
| GA4 login and property | Client | Google OAuth grant plus selected property |
| Search Console login and site | Client | Google OAuth grant plus selected accessible site |
| Branding, storage and automation defaults | Account | Shared owner settings |
| Separate Slack/automation destinations | Client | Optional override; blank destinations explicitly disable delivery |

Account settings prioritizes account access, concise client setup guidance, shared
Meta and Drive, branding, designs, retention and other platforms. Automations is last
and collapsed. Billing stays on its dedicated page. GA4/GSC controls are removed from
Account; saved grants and existing inherited client links remain intact. New setup
and legacy OAuth callback feedback direct users to Client settings.

## Example with ten distinct Google identities

1. Sign in to NextReport with the owner's product login.
2. Create each client as a separate workspace record.
3. In that client's settings, authorize the Meta profile that has access and explicitly
   link its ad-account ID. A shared Meta profile can serve multiple clients.
4. For GA4, authorize the Google identity with access, then select the client's property.
5. For Search Console, authorize its Google identity and select the client's site.
6. Reuse the shared Drive identity, or authorize an override, then choose the destination
   folder when saving a report. Folder IDs alone do not grant Drive access.
7. Repeat for other clients; one client's profile change does not replace another
   client's override. Account settings displays defaults, not a directory of all
   client logins; each client's settings displays its effective identity.

A provider login can access more than one client. One hundred clients do not inherently
require one hundred Google identities. GA4/GSC access can be delegated to a Google
identity through the provider's permissions, and Meta access is based on Facebook/
Business Portfolio permissions. There is no required universal parent email that owns
all four platforms. OAuth authorization is separate from NextReport authentication;
client passwords are not stored or collected by this workflow.

## Reviewed paths and protections

- `client-provider-oauth.ts`: signed/encrypted client context, initiating owner/state
  checks, scoped callback persistence and client return destinations.
- `client-provider-connections.ts`: owner-scoped encrypted credentials, fail-closed
  corrupt overrides, token refresh written back to the original credential row,
  and resource-binding guards against credential replacement races.
- Meta ad-account listing and report API sync: resolve selected client's credentials.
- GA4 session/property linking and Search Console service/site linking: use effective
  client grants and resource access checks.
- Report schedule service: resolves the client's effective grants before generation.
- Report Drive save: validates report ownership, resolves client Drive credentials,
  and saves the remembered destination for that client.
- Removing/replacing client credentials clears that client's affected binding/cache.
  Shared GSC/Drive replacement already clears inherited site/folder bindings.
- Fixed in this change: shared GA4 replacement also clears inherited property links
  and website snapshots; client-specific GA4 overrides are excluded. Affected clients
  must explicitly relink, rather than keep a property from a different Google profile.

Validation: 97 focused tests across encrypted connection resolution, owner checks,
OAuth callbacks, resets, GA4/GSC linking, Drive save progress and schedules. Tests
include wrong-owner and changed-credential rejection. Provider requests are mocked;
this audit does not certify live OAuth grants, provider app-review permissions or
continued access after revocation. Drive uses `drive.file`; saves to existing client folders and Shared Drives still need live verification against Google permissions and organization sharing policies. A pasted folder link alone is not proof of access.

## Required team capability — not implemented

For the agency example, the intended design is one billable organization with separate
member logins, not ten subscriptions or a shared password:

- Owner/admin manages subscription, invitations, members and connection grants.
- Members see only assigned clients; owners/admins can assign multiple staff members
  to a client and temporarily add a backup assignee.
- Mohit can have clients 1–10, Rohit 11–20, then Rohit can additionally be assigned 1–10.
  Access to a client does not independently grant permission to reveal/export OAuth
  credentials, change billing, invite members or disconnect shared profiles.
- The workspace owns clients, billing and shared connections. Members perform actions
  using workspace/client grants without receiving raw tokens.
- Every client/report/dashboard/export/scheduler/support/OAuth path must enforce the
  same membership and assignment checks. Invitations need expiry, acceptance and
  revocation; removal must take effect for existing sessions and background jobs.
- Existing owners need a migration to their own workspace, with clients, reports,
  subscriptions and tokens preserved. Counts/limits must be workspace-based and
  audit events record who changed assignments, credentials and report settings.

A Team settings screen is only appropriate once those persistence, authorization and
migration requirements are implemented and tested. This audit does not add a cosmetic
invite control or weaken current ownership checks to simulate team access.


## Profile count versus plan capacity

One shared Meta default is stored at Account level. Clients can authorize different
Facebook profiles individually, all under the same subscription. The plan cap counts
active Client records across the owner, not Facebook profiles, visible Meta assets or
a lifetime count of every ad-account ID ever used. A client links one Meta ad-account
at a time. Provider connection rows do not create extra client slots.

`createClientWithinCapacity` locks the owner row, counts all its Client records and
rejects creation at the plan limit, including concurrent create/duplicate requests.
Therefore a 100-client plan can have 40 clients using profile A and 60 using profile B;
creating client 101 is rejected. Accounts accessible on Facebook but not added as
clients do not consume slots. This change does not impose a separate Facebook-login
cap or introduce a global multi-profile catalogue.
