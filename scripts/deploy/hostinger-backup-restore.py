#!/usr/bin/env python3
"""Restore rehearsal of the application public schema in a disposable local cluster."""
import datetime
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import pwd
import shutil
import subprocess
import tarfile
import tempfile

NODE = '/opt/nextreport/node/bin/node'
OPS = Path('/opt/nextreport/ops')
BACKUPS = Path('/root/nextreport-backups')
BIN = Path('/usr/lib/postgresql/19/bin')


def local_environment(socket):
    # Never inherit PGHOST, DATABASE_URL or any production configuration.
    return {'PATH':'/usr/bin:/bin', 'HOME':'/opt/nextreport/home', 'LANG':'C.UTF-8',
            'PGHOST':str(socket), 'PGPORT':'55432', 'PGUSER':'nextreport_restore',
            'PGDATABASE':'nextreport_restore_check', 'PGSSLMODE':'disable', 'PGCONNECT_TIMEOUT':'10'}


def main():
    if os.geteuid() != 0:
        raise SystemExit('STOP: use the root console.')
    os.umask(0o077)
    lock = (BACKUPS / 'backup.lock').open('a')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    latest_path = BACKUPS / 'latest.json'
    latest = json.loads(latest_path.read_text())
    encrypted = Path(latest['file'])
    if encrypted.parent != BACKUPS or not encrypted.is_file() or latest.get('offServerVerified') is not True:
        raise SystemExit('STOP: a verified encrypted backup is required.')
    for name in ['initdb', 'pg_ctl', 'createdb', 'psql', 'pg_restore']:
        if not (BIN / name).is_file():
            raise SystemExit('STOP: local restore tool missing: ' + name)
    account = pwd.getpwnam('nextreport')
    base = Path(tempfile.mkdtemp(prefix='restore-check-', dir='/opt/nextreport/home'))
    os.chown(base, account.pw_uid, account.pw_gid)
    socket = base / 'socket'
    socket.mkdir(mode=0o700)
    os.chown(socket, account.pw_uid, account.pw_gid)
    data = base / 'cluster'
    env = local_environment(socket)
    started = False
    stop_failed = False
    log_path = BACKUPS / 'restore-check.log'
    with log_path.open('w') as log, tempfile.TemporaryDirectory(prefix='.decrypt-', dir=BACKUPS) as scratch:
        def local(args, **kwargs):
            return subprocess.run(['/usr/sbin/runuser', '-u', 'nextreport', '--', *map(str,args)], env=env, check=True, stdout=log, stderr=log, timeout=600, **kwargs)
        try:
            spec = importlib.util.spec_from_file_location('backup_ops', OPS / 'backup.py')
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            if module.sha256(encrypted) != latest['encryptedSha256']:
                raise RuntimeError('Encrypted archive checksum mismatch.')
            archive = Path(scratch) / 'backup.tar'
            subprocess.run([NODE, str(OPS / 'backup-crypto.cjs'), 'decrypt', str(encrypted), str(archive), '/opt/nextreport/control/backup-encryption.key'], check=True, stdout=log, stderr=log, timeout=300)
            dump = base / 'database.dump'
            with tarfile.open(archive) as tar:
                member = tar.getmember('database.dump')
                if not member.isfile():
                    raise RuntimeError('Invalid database archive member.')
                with tar.extractfile(member) as source, dump.open('xb') as target:
                    shutil.copyfileobj(source, target)
            os.chown(dump, account.pw_uid, account.pw_gid)
            local([BIN / 'initdb', '-D', data, '--username=nextreport_restore', '--encoding=UTF8', '--no-locale', '--auth=trust'])
            local([BIN / 'pg_ctl', '-D', data, '-l', base / 'postgres.log', '-o', f"-k {socket} -p 55432 -c listen_addresses='' -c shared_buffers=32MB -c max_connections=10", '-w', 'start'])
            started = True
            local([BIN / 'createdb', '-h', socket, '-p', '55432', '-U', 'nextreport_restore', 'nextreport_restore_check'])
            # Restore exclusively to the brand-new private local database above.
            local([BIN / 'pg_restore', '-h', socket, '-p', '55432', '-U', 'nextreport_restore', '-d', 'nextreport_restore_check', '--schema=public', '--clean', '--if-exists', '--no-owner', '--no-acl', '--exit-on-error', dump])
            counts = subprocess.check_output([str(BIN / 'psql'), '-X', '-w', '-h', str(socket), '-p', '55432', '-U', 'nextreport_restore', '-d', 'nextreport_restore_check', '-At', '-c', 'SELECT json_build_object(\'users\',(SELECT count(*) FROM "User"),\'clients\',(SELECT count(*) FROM "Client"),\'reports\',(SELECT count(*) FROM "Report"))'], env=env, stderr=log, timeout=30)
            result = json.loads(counts)
            record = {'backup':str(encrypted), 'encryptedSha256':latest['encryptedSha256'], 'publicSchemaRestored':True, 'counts':result, 'testedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
            (BACKUPS / 'restore-check.json').write_text(json.dumps(record, indent=2) + '\n')
            state = json.loads(Path('/var/lib/nextreport-backup/status.json').read_text())
            if state.get('encryptedSha256') != latest['encryptedSha256']:
                raise RuntimeError('Backup changed during restore rehearsal.')
            state.update(restoreVerified=True, restoredSha256=latest['encryptedSha256'])
            module.publish_health(state)
            print('RESTORE CHECK PASSED: application public schema restored into an isolated local database.')
            print('Restored counts: ' + json.dumps(result))
            print('Production database and configuration were not modified.')
        except Exception:
            print('RESTORE CHECK FAILED. Live database unchanged. Private log: ' + str(log_path))
            raise SystemExit(1)
        finally:
            if started or (data / 'postmaster.pid').exists():
                try:
                    local([BIN / 'pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop'])
                except Exception:
                    stop_failed = True
                    print('Temporary cluster needs a manual stop. Private directory: ' + str(base))
            if not stop_failed:
                shutil.rmtree(base)
    if stop_failed:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
