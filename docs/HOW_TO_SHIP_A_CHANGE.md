# Shipping NextReport changes

Production is https://nextreport.net on Hostinger. Vercel Git deployments and
scheduled jobs are retired; private Vercel Blob remains in use for storage.

1. Review the diff and run focused tests for the affected behavior, then the
   required CI checks. Use mocked integrations and a disposable local database.
2. Build with `npx next build --webpack` for code validation. `npm run build`
   also applies migrations, so never point an audit build at production.
3. If the schema changes, prepare the reviewed additive migration and verify
   backup/restore freshness before deployment. The automatic deployment guard
   refuses migrations that have not been applied. Do not reset production.
4. Commit tested changes and push `main`. The **Deploy to Hostinger** workflow
   uses a restricted SSH account to stage and activate the pinned revision.
   Do not start a Vercel deployment or create a PR for this workflow.
5. Confirm CI and Hostinger deployment succeeded for that exact commit. Check
   public pages, canonical URLs, redirects and affected authenticated flows.
   Do not send real email or payment events merely to run a smoke test.
6. For problems, use the documented Hostinger rollback procedure and private
   service logs. Report exactly which flows were tested and any remaining gaps.

See [deployment/rollback](../scripts/deploy/hostinger-autodeploy.md) and
[backup/restore](../scripts/deploy/hostinger-backups.md). Old `.in` callback
compatibility and historical source evidence must not be removed blindly.
