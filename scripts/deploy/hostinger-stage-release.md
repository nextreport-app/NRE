# Stage a Hostinger release

Run `hostinger-stage-release.py --commit <full SHA>` from the prepared VPS root console, after reviewing and checksum-verifying the helper. It creates `/opt/nextreport/releases/<SHA>`, checks out that immutable public GitHub commit, installs locked dependencies as the unprivileged `nextreport` account checks Prisma migration status read-only and runs Next's Webpack build directly. It never invokes `npm run build` (which includes database migrations), writes systemd configuration or restarts the application.

Only the build step receives production environment settings, parsed privately by Node's dotenv parser. Build connections receive `PGOPTIONS` requesting read-only transactions. This is a staging safeguard, not a substitute for database permissions or a backup. Output logs remain root-private in `/opt/nextreport/control/stage-<SHA-prefix>.log`; never paste a full log without redaction. Existing release directories are refused. A failed/incomplete staging directory is not a valid release and must be investigated before retrying.

Activation is a separate operator step: preserve the current service override, switch only to the verified built release, check homepage/login and roll back on startup failure. Database schema must already match the selected commit. Test provider connections, existing report downloads, Drive saves and report generation after switching. Keep prior builds for rollback; only retire old directories after checking the live service's WorkingDirectory and ExecStart.

The read-only migration gate also recognises the single historical
`20260808150000_add_report_emails_sent` ledger entry, only when the canonical
email-count guard checksum and integer/not-null/default-zero column match.
Unfinished, unapplied or other unknown migrations block staging. No ledger rows
are changed. `hostinger-repair-compass-deploy.py` updates the pinned installed
staging helper under deployment locks and preserves a verified inactive incomplete
target in a root-private archive, never deleting it or changing application data.
