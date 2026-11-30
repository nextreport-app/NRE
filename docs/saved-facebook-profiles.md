# Saved Facebook profiles

Account → Facebook profiles now keeps multiple authorized Facebook identities under one NextReport owner. **Add Facebook profile** starts `/api/meta/connect`; it does not open My Clients. Each profile has its own account list, status and disconnect action. The add action sits below these controls.

On Import, choose **Facebook profile → Ad account → Sync & analyze**. Client settings exposes the same profile choice. Choosing another profile clears that client's old ad-account link and budget snapshot, and invalidates the wizard's previous import. The first successful import establishes the new ad-account link. Existing account-mismatch acknowledgement remains required when choosing a different account within a profile.

Facebook controls its login session. To authorize another person, switch Facebook accounts before consent. Reauthorizing the same Facebook ID refreshes that saved identity rather than adding a duplicate. OAuth owner/state checks still apply. A new profile authorized from Client settings is selected only for that client, not made the default for every client.

## Credentials and deployment

- `SharedMetaProfile` stores owner-scoped, encrypted credentials, unique by owner and Facebook ID. Client provider rows reference the selected saved profile; credentials are not copied into every client.
- Existing User-level defaults are exposed as `default` without changing their stored grant. Existing private client grants continue working and appear as a client connection until the owner explicitly changes them. No grants are inferred or merged by a person's name or Facebook ID.
- Refreshes update the exact originating profile with a credential snapshot guard. Client asset writes also guard the selected connection. Missing, corrupt, unowned or disconnected saved grants remain disconnected; they never silently inherit the default.
- Disconnect keeps a disabled identity so reconnect can restore it. Facebook's verified data-deletion callback removes matching shared grants and disables matching private grants. A deleted shared row leaves disconnected placeholder credentials on its former client references.
- Imports, scheduled preparation, performance and budget services use the existing client credential resolver and therefore the selected profile. Switching profiles clears the ad-account association, so existing schedules need review before they can run again.
- Profiles do not create Client rows or increase client capacity. The existing active-client limit applies across the owner's whole subscription. Team seats and staff assignments are separate from provider login authorization.

Deploy the additive `20261130120000_saved_meta_profiles` migration with the generated Prisma client and application. No existing credentials need a data migration. Do not roll back to code that ignores selected profiles without a connection-aware transition. Implementation validation does not apply production migrations or authorize live Facebook accounts.

## Verification

Regression coverage includes OAuth ownership, deduplication, cross-owner isolation, explicit account-list credentials, shared refresh races, deletion, missing/corrupt credentials, profile changes during import, and safe browser metadata. The new tests run in `npm run test:meta-api`.

Mocked headless Chromium checks at 1440px and 390px exercise two saved profiles, the separate OAuth add action, per-profile account loading, profile selection and sync payload, stale-import clearing, focus refresh after another tab changes/disconnects a profile, and horizontal overflow. Live Facebook consent/account switching still needs verification with authorized test profiles after deployment.
