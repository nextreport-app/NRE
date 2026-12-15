# Hostinger encrypted backups

The root-operated backup service creates a consistent `pg_dump` custom archive, verifies its table of contents, and bundles it with the effective runtime environment, NextReport Nginx/TLS and systemd configuration. It records the running release path. AES-256-GCM encrypts the bundle with a randomly generated root-private recovery key before any off-server upload. The key itself is excluded from the bundle and is never sent to Blob storage.

The upload process runs as `nextreport`, not root. It receives encrypted bytes over stdin and uses the existing private Blob SDK/token to upload them under `nextreport-backups/`. It reads back the encrypted file and checks SHA-256 before pruning older encrypted backups. Only matching filenames in that namespace are eligible for retention. Existing report/media paths are never pruned by this backup helper. Fourteen successful snapshots are retained locally and off-server. Private logs/receipts live under `/root/nextreport-backups`; their contents must not be pasted unredacted.

`hostinger-prepare-backups.py --commit <full SHA>` downloads its checksum-pinned helper files, prepares the backup units and creates a recovery key only if absent. Existing tooling is refused, and existing valid keys are preserved. It never starts jobs, enables timers, restarts the app or runs database migrations. The installer adds a cleanup gate to the already-prepared cleanup unit.

The nightly backup is scheduled at 02:00 UTC. Its post-step decrypts the backup and restores the application `public` schema in a freshly initialized temporary PostgreSQL 19 cluster. That cluster has no TCP listener and uses a unique private Unix socket. Restore commands use an independently constructed environment and explicit local socket/database arguments, never production URLs. It is stopped and removed afterward. Counts of restored users/clients/reports are recorded without their contents. A restore failure fails the backup service; private diagnostics remain on the VPS.

This tests application-schema recoverability, not re-creation of Supabase-managed schemas/extensions/roles. The full database archive remains available, but restoring a full Supabase service needs provider-specific steps. Report media is still in the original private Blob store; this is a DB/configuration backup, not an independent copy of all report media.

A root-owned, non-secret `/var/lib/nextreport-backup/status.json` records backup/restore verification and the matching encrypted digest. The cleanup service account can read but cannot modify it. Cleanup refuses to run unless off-server verification and a matching restore rehearsal succeeded within eight hours. At the usual 04:00 UTC cleanup time, a failed 02:00 backup therefore prevents cleanup. Other normal application retention entry points are unchanged; this gate protects the scheduled cleanup job only.

Before enabling the timer or cleanup:
1. Run the backup service manually and confirm its backup and restore post-step succeed.
2. Save `/opt/nextreport/control/backup-encryption.key` securely outside the VPS, such as a password manager. Do not paste it into chat, commit it, or store it in Blob next to the encrypted backups. Losing it makes encrypted backups unrecoverable.
3. Verify the safe status summary and enable the daily backup timer. Then enable the prepared cleanup timer.
4. Observe timer/journal results and arrange ongoing backup-failure monitoring. VPS snapshots supplement this service; they do not replace an independently retained recovery key or protect the external Blob store.

To recover, preserve the source archive and recovery key, decrypt into a private temporary location with `backup-crypto.cjs decrypt <encrypted> <output.tar> <key-file>`, and verify its manifest/database archive. Restore to an isolated database first. Never restore over production as a routine check. Recreate configuration under its original restrictive permissions, install the recorded release, and validate integrations before DNS/cutover. Do not publish decrypted archives.
