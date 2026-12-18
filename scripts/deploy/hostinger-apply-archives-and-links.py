#!/usr/bin/env python3
"""Apply only the additive report archives and routine links migration, without deploying or restarting the app."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import shutil
import subprocess
import tempfile

NODE = '/opt/nextreport/node/bin/node'
CONTROL = Path('/opt/nextreport/control')
MIGRATION = '20261219130000_archives_and_routine_links'
LEGACY_EMAIL_MIGRATION = '20260808150000_add_report_emails_sent'
EMAIL_GUARD_MIGRATION = '20261027131000_report_email_count_guard'
REPOSITORY = 'https://github.com/nextreport-app/NRE.git'


class PreparationError(RuntimeError):
    """Messages contain only operator-safe checks, never subprocess output or credentials."""


def migration_names(names):
    return ', '.join(name if re.fullmatch(r'[A-Za-z0-9_-]{1,160}', name) else '[unrecognized name]' for name in sorted(names))


def failure_reason(error):
    return str(error) if isinstance(error, PreparationError) else type(error).__name__


def validate_pending(applied, folders, expected_checksum, *, email_column=None, email_guard_checksum=None):
    if any(not row.get('finished_at') and not row.get('rolled_back_at') for row in applied):
        raise PreparationError('An earlier migration needs review.')
    finished = {row['migration_name']: row for row in applied if row.get('finished_at') and not row.get('rolled_back_at')}
    missing = set(finished) - set(folders)
    # Some installations recorded the manual email counter addition before its
    # canonical idempotent migration existed. Keep that ledger entry untouched.
    # Accept only this named legacy record, with independently verified schema
    # and an applied, byte-matching canonical guard migration.
    if LEGACY_EMAIL_MIGRATION in missing:
        guard = finished.get(EMAIL_GUARD_MIGRATION)
        column = email_column or {}
        correct_column = (column.get('data_type') == 'integer' and column.get('is_nullable') == 'NO'
                          and bool(re.fullmatch(r'\(?0\)?(?:::integer)?', column.get('column_default') or '')))
        if not (EMAIL_GUARD_MIGRATION in folders and guard and email_guard_checksum
                and guard.get('checksum') == email_guard_checksum and correct_column):
            raise PreparationError('Legacy email-count migration needs review: its integer/not-null/default-zero column and canonical applied migration must match.')
        missing.remove(LEGACY_EMAIL_MIGRATION)
    if missing:
        raise PreparationError('Applied migrations absent from the tested revision: ' + migration_names(missing))
    pending = set(folders) - set(finished)
    if pending not in ({MIGRATION}, set()):
        raise PreparationError('Other migrations are pending; no migration was applied. Pending: ' + migration_names(pending))
    if MIGRATION in finished and finished[MIGRATION]['checksum'] != expected_checksum:
        raise PreparationError('report archives and routine links migration checksum differs.')
    return bool(pending)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit', required=True)
    args = parser.parse_args()
    if os.geteuid() != 0 or not re.fullmatch(r'[a-f0-9]{40}', args.commit):
        raise SystemExit('STOP: use the root console and a full tested commit SHA.')
    os.umask(0o077)
    lock = (CONTROL / 'github-deployment.lock').open('a')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    activation_lock = (CONTROL / 'deployment.lock').open('a')
    fcntl.flock(activation_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    live = Path(subprocess.check_output(['systemctl', 'show', 'nextreport', '--property=WorkingDirectory', '--value'], text=True).strip()).resolve()
    if live.parent != Path('/opt/nextreport/releases') or not (live / '.next/BUILD_ID').is_file():
        raise SystemExit('STOP: current built release could not be verified.')
    account = pwd.getpwnam('nextreport')
    work = Path(tempfile.mkdtemp(prefix='reporting-migration-', dir='/opt/nextreport'))
    os.chmod(work, 0o755)
    os.chown(work, account.pw_uid, account.pw_gid)
    log_path = CONTROL / ('reporting-migration-' + args.commit[:12] + '-' + work.name.rsplit('-', 1)[-1] + '.log')
    env = {**os.environ, 'PATH': '/opt/nextreport/node/bin:/usr/bin:/bin'}
    settings = json.loads(subprocess.check_output([NODE, '-e', 'process.stdout.write(JSON.stringify(require("node:util").parseEnv(require("node:fs").readFileSync(process.argv[1],"utf8"))))', str(CONTROL / 'production.hostinger.env')], text=True))
    migration_env = {**env, **settings}
    migration_env.pop('PGOPTIONS', None)
    with log_path.open('x') as log:
        def run(command, *, private_env=env, cwd=work, as_app=False, timeout=300):
            result = subprocess.run((['/usr/sbin/runuser', '-u', 'nextreport', '--'] if as_app else []) + command, cwd=cwd, env=private_env, stdout=log, stderr=log, timeout=timeout)
            if result.returncode:
                raise PreparationError('A preparation or migration step failed; inspect the private log.')
        try:
            print('Checking backup and restore freshness...', flush=True)
            run(['/usr/bin/python3', '/opt/nextreport/ops/backup-gate.py'], as_app=True)
            print('Loading the tested revision...', flush=True)
            checkout = work / 'source'
            run(['git', 'clone', '--no-checkout', REPOSITORY, str(checkout)], as_app=True)
            run(['git', '-C', str(checkout), 'checkout', '--detach', args.commit], as_app=True)
            if (checkout / '.git/HEAD').read_text().strip() != args.commit:
                raise PreparationError('Commit mismatch.')
            if (checkout / 'package-lock.json').read_bytes() != (live / 'package-lock.json').read_bytes():
                raise PreparationError('Dependency changes require a separate reviewed migration procedure.')
            print('Dependencies verified.', flush=True)
            (checkout / 'node_modules').symlink_to(live / 'node_modules', target_is_directory=True)
            sql = checkout / 'prisma/migrations' / MIGRATION / 'migration.sql'
            checksum = hashlib.sha256(sql.read_bytes()).hexdigest()
            inspection = """
const {Client}=require(process.argv[1]);
(async()=>{
 const c=new Client({connectionString:process.env.DIRECT_URL||process.env.DATABASE_URL});
 await c.connect();
 try {
  await c.query('BEGIN READ ONLY');
  const r=await c.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM "_prisma_migrations"');
  const column=await c.query('SELECT data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1 AND column_name=$2',['Report','emailsSent']);
  process.stdout.write(JSON.stringify({migrations:r.rows,emailColumn:column.rows[0]||null}));
  await c.query('COMMIT');
 } finally {await c.end()}
})().catch(()=>process.exit(1));
"""
            checked = subprocess.run([NODE, '-e', inspection, str(live / 'node_modules/pg')], env=migration_env, capture_output=True, text=True, timeout=30)
            if checked.returncode:
                log.write(checked.stderr)
                raise PreparationError('Private migration-history check failed.')
            folders = [p.name for p in (checkout / 'prisma/migrations').iterdir() if p.is_dir() and (p / 'migration.sql').is_file()]
            print('Database migration history read.', flush=True)
            history = json.loads(checked.stdout)
            guard_sql = checkout / 'prisma/migrations' / EMAIL_GUARD_MIGRATION / 'migration.sql'
            pending = validate_pending(history['migrations'], folders, checksum,
                                       email_column=history.get('emailColumn'),
                                       email_guard_checksum=hashlib.sha256(guard_sql.read_bytes()).hexdigest())
            if any(row['migration_name'] == LEGACY_EMAIL_MIGRATION and row.get('finished_at') and not row.get('rolled_back_at') for row in history['migrations']):
                print('Legacy email-count record verified; database history preserved.', flush=True)
            if pending:
                print('Applying the additive report archives and routine links migration...', flush=True)
                run([NODE, str(live / 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], private_env=migration_env, cwd=checkout, as_app=True)
            run([NODE, str(live / 'node_modules/prisma/build/index.js'), 'migrate', 'status'], private_env={**migration_env, 'PGOPTIONS': '-c default_transaction_read_only=on'}, cwd=checkout, as_app=True)
            print('ARCHIVES AND ROUTINE LINKS DATABASE READY. Existing routines preserved. Live app unchanged; no jobs or emails invoked.')
        except Exception as error:
            print('Preparation check: ' + failure_reason(error), flush=True)
            raise SystemExit('STOP: migration preparation did not complete. Do not deploy yet. Private log: ' + str(log_path))
        finally:
            shutil.rmtree(work)


if __name__ == '__main__':
    main()
