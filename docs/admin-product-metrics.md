# Admin product metrics

`/admin/metrics` requires a currently verified approved staff identity.

- Registered accounts counts current User rows, including staff/test accounts.
- Recorded completed reports and the first recorded report use persistent per-user summaries. A database trigger updates the summary on the first completion timestamp, including completions from older app instances during deployment. Completion updates, the first-completion claim and its receipt share a database transaction. Retrying/concurrently finishing a report cannot increment the total twice; regeneration of an already-counted report keeps its first timestamp.
- Report/client deletion and the existing 90-day receipt purge leave these User summaries intact. Deleting the User deletes its summary normally. The table separately shows how many completed report rows are still stored.
- On deployment, summaries are backfilled from surviving COMPLETE receipts plus retained COMPLETE reports missing a receipt, deduplicated by report ID. Existing users are marked `reportHistoryIncomplete`; data already deleted before tracking/purged before this snapshot cannot be reconstructed. Imported creation-time dates are marked estimates. New users start with complete tracking.
- Active paid accounts uses the same subscription entitlement rules as the app and excludes admin overrides. Plan names are the public Freelancer/Agency/Agency Plus names. The table includes trial end, paid-through and subscription-start dates.
- Recorded payments counts BillingPayment records; it is not a count of distinct historical subscription contracts. Older/manual access may have no payment receipts.
- Last login records future successful Auth.js signIn events for password and Google sign-in. Session reads/refreshes do not count. Historical unknown values remain null and appear as “Not recorded yet”. No past login time is inferred from signup, email verification or account-update timestamps.

The additive schema migration runs through the normal deployment pipeline. Test migration/backfill and generation concurrency on an isolated database; never use the production build command as a local check.
