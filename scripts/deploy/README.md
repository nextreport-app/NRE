# Hostinger migration helpers

`hostinger-prepare.sh` is an operator-run initial preparation script for the existing Ubuntu VPS. It is not an application deployment and does not run in CI automatically.

It requires root, refuses an existing `/opt/nextreport`, and:
- creates a private local archive of Nginx/systemd configuration, TLS configuration when present, root crontab and timer inventory;
- downloads the latest Node 22 Linux binary from the official HTTPS distribution and verifies its SHA-256 against the official manifest;
- installs Node only into `/opt/nextreport/node`, leaving the system Node, running services, firewall and DNS unchanged.

Run a script from a reviewed commit and verify the script checksum before executing. Local configuration archives can contain secrets: keep them private and never paste their contents into chat. They are not a full server/database backup and do not replace independent backup before cutover.

After preparation, production environment export, database backup, Blob access, application build, systemd/reverse-proxy setup and pre-cutover tests are still required. Do not point DNS at an untested installation.
