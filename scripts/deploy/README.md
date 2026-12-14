# Hostinger migration helpers

`hostinger-prepare.sh` is an operator-run initial preparation script for the existing Ubuntu VPS. It is not an application deployment and does not run in CI automatically.

It requires root, refuses an existing `/opt/nextreport`, and:
- creates a private local archive of Nginx/systemd configuration, TLS configuration when present, root crontab and timer inventory;
- downloads the latest Node 22 Linux binary from the official HTTPS distribution and verifies its SHA-256 against the official manifest;
- installs Node only into `/opt/nextreport/node`, leaving the system Node, running services, firewall and DNS unchanged.

Run a script from a reviewed commit and verify the script checksum before executing. Local configuration archives can contain secrets: keep them private and never paste their contents into chat. They are not a full server/database backup and do not replace independent backup before cutover.

After preparation, production environment export, database backup, Blob access, application build, systemd/reverse-proxy setup and pre-cutover tests are still required. Do not point DNS at an untested installation.

`hostinger-export-vercel-env.sh` is the next operator-run step after Vercel CLI login. It verifies the existing `project-nre/nre` project without creating/linking/deploying one, then exports production settings to the root-private `/opt/nextreport/control/production.env`. Existing exports are backed up before replacement. Terminal output contains presence checks, never environment values. Missing export entries require investigation: they may be unconfigured or unavailable to export (for example, sensitive settings). This step does not validate live database/Blob connectivity and does not apply settings to a running app.

`hostinger-check-env.cjs` audits an existing export read-only using Node 22 or newer. Pass its path as the first argument. Both checks reject `[SENSITIVE]` and `[REDACTED]` placeholders, even when core settings appear nonempty. Vercel sensitive production values cannot be recovered using `env pull`; recover original values from an existing private backup or the provider where available. Preserve original encryption keys before replacing credentials. Do not build or start the application with withheld placeholders. Output contains variable names only.
