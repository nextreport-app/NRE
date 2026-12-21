# Hostinger release storage retention

Every immutable deployment previously retained its own dependencies and Next build.
These files grow with deployment frequency, even without customer traffic.

`hostinger-release-retention.py` inventories the live systemd working directory,
`control/deployment-current.json`, and process working directories/command paths.
It retains all referenced releases, the five newest completed builds, and anything
built within the last hour. Missing or inconsistent active/rollback state blocks
cleanup. Incomplete, unexpected and symlinked release directories are skipped.

The only deletion targets are `node_modules` and `.next` in eligible completed
40-character SHA release directories. Repository source, `.git`, local report files,
configuration, databases, backups, `/opt/nextreport/source`, other websites and
anything outside the release build directories are preserved. Old retired releases
require rebuilding their dependencies/output before manual reactivation. Current
and recorded rollback releases remain ready to run.

The default is a read-only dry run. `--apply` checks local homepage/login health,
removes approved artifact directories with symlink-safe Python removal, checks
health again, and records a private `control/release-retention-status.json` receipt.
No application restart, migration, customer email or report job is invoked.
Cleanup holds the existing GitHub deployment and activation locks and its own lock;
it skips when any are busy. A nested mount prevents artifact deletion.

`--install` installs a root-owned helper plus `nextreport-release-retention.service`
and `.timer`. The timer runs every 15 minutes at low CPU/I/O priority; it does not
modify existing deployment accounts, SSH keys, secrets, backups or application
service units. It only replaces previously managed maintenance files. Check with:

```bash
systemctl status nextreport-release-retention.timer --no-pager
journalctl -u nextreport-release-retention.service -n 30 --no-pager
```

Use a checksum-verified, immutable helper from the repository in the root console:

```bash
python3 /root/hostinger-release-retention.py
python3 /root/hostinger-release-retention.py --apply --install
```

The post-cleanup output shows actual free space and flags less than 8 GiB remaining.
This bounds retained heavy builds; source checkouts still occupy some space and
future storage should continue to be monitored. It does not replace report, backup
or log retention policies. Do not disable other websites or delete databases to
resolve duplicate-build accumulation.

For the initial disk incident this operations-only commit intentionally skips the
application deployment workflow to avoid building another release before cleanup.
The full deployment tooling suite is run locally before publication. The root
console installation is required: ordinary app deployments do not overwrite
root-owned operational helpers.
