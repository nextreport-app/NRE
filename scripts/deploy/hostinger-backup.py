#!/usr/bin/env python3
"""Root-operated encrypted DB/config backup; off-server upload runs unprivileged."""
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile
from urllib.parse import urlsplit, unquote

NODE = '/opt/nextreport/node/bin/node'
CONTROL = Path('/opt/nextreport/control')
OPS = Path('/opt/nextreport/ops')
BACKUPS = Path('/root/nextreport-backups')
KEY = CONTROL / 'backup-encryption.key'


def configuration():
    r = subprocess.run([NODE, '-e', 'process.stdout.write(JSON.stringify(require("node:util").parseEnv(require("node:fs").readFileSync(process.argv[1],"utf8"))))', str(CONTROL / 'production.hostinger.env')], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError('Private settings could not be read.')
    return json.loads(r.stdout)


def pg_environment(settings):
    u = urlsplit(settings['DIRECT_URL'])
    return {'PATH': '/usr/bin:/bin', 'PGHOST': u.hostname, 'PGPORT': str(u.port or 5432),
            'PGUSER': unquote(u.username), 'PGPASSWORD': unquote(u.password),
            'PGDATABASE': unquote(u.path.lstrip('/')), 'PGSSLMODE': 'require', 'PGCONNECT_TIMEOUT': '15'}


def sha256(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def publish_health(value):
    path = Path('/var/lib/nextreport-backup/status.json')
    temporary = path.with_name('status.' + str(os.getpid()) + '.tmp')
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
    os.fchmod(fd, 0o644)
    with os.fdopen(fd, 'w') as handle:
        json.dump(value, handle)
    os.replace(temporary, path)


def main():
    if os.geteuid() != 0:
        raise SystemExit('STOP: backup requires the root service account.')
    os.umask(0o077)
    BACKUPS.mkdir(mode=0o700, exist_ok=True)
    BACKUPS.chmod(0o700)
    lock = (BACKUPS / 'backup.lock').open('a')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit('Backup already running.')
    if not KEY.is_file():
        raise SystemExit('STOP: backup recovery key is missing.')
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    output = BACKUPS / ('nextreport-' + stamp + '.tar.enc')
    log_path = BACKUPS / ('backup-' + stamp + '.log')
    with log_path.open('x') as log, tempfile.TemporaryDirectory(prefix='.working-', dir=BACKUPS) as scratch:
        def run(args, **kwargs):
            return subprocess.run(args, check=True, stdout=log, stderr=log, timeout=600, **kwargs)
        try:
            settings = configuration()
            dump = Path(scratch) / 'database.dump'
            run(['/usr/bin/pg_dump', '--no-password', '--format=custom', '--no-owner', '--no-acl', '--lock-wait-timeout=15000', '--file', str(dump)], env=pg_environment(settings))
            run(['/usr/bin/pg_restore', '--list', str(dump)])
            live = subprocess.check_output(['systemctl', 'show', 'nextreport', '--property=WorkingDirectory', '--value'], text=True).strip()
            if not live.startswith('/opt/nextreport/') or not Path(live, 'package.json').is_file():
                raise RuntimeError('Live release could not be verified.')
            manifest = {'createdAt': stamp, 'release': live, 'databaseDumpSha256': sha256(dump), 'scope':'database and application configuration; report media remains in existing Blob storage'}
            bundle = Path(scratch) / 'backup.tar'
            with tarfile.open(bundle, 'w') as archive:
                archive.add(dump, arcname='database.dump')
                paths = [CONTROL / 'production.hostinger.env', Path('/etc/nginx/sites-available/nextreport'), Path('/etc/ssl/nextreport'), Path('/etc/nginx/sites-available/nextreport-net'), Path('/etc/ssl/nextreport-net'), Path('/etc/systemd/system/nextreport.service'), Path('/etc/systemd/system/nextreport.service.d')]
                paths += list(Path('/etc/systemd/system').glob('nextreport-*.service')) + list(Path('/etc/systemd/system').glob('nextreport-*.timer'))
                for path in paths:
                    if path.exists():
                        archive.add(path, arcname='config/' + str(path).lstrip('/'))
                info = Path(scratch) / 'manifest.json'
                info.write_text(json.dumps(manifest))
                archive.add(info, arcname='manifest.json')
            run([NODE, str(OPS / 'backup-crypto.cjs'), 'encrypt', str(bundle), str(output), str(KEY)])
            digest = sha256(output)
            upload_env = {'PATH':'/opt/nextreport/node/bin:/usr/bin:/bin', 'BLOB_READ_WRITE_TOKEN':settings['BLOB_READ_WRITE_TOKEN']}
            with output.open('rb') as data:
                upload = subprocess.run(['/usr/sbin/runuser', '-u', 'nextreport', '--', NODE, str(OPS / 'backup-store.mjs'), live, 'nextreport-backups/' + output.name, digest], stdin=data, stdout=subprocess.PIPE, stderr=log, env=upload_env, timeout=600, check=True)
            receipt = json.loads(upload.stdout)
            if receipt.get('verified') is not True or receipt.get('sha256') != digest:
                raise RuntimeError('Off-server verification failed.')
            manifest.update(encryptedSha256=digest, encryptedBytes=output.stat().st_size, offServerVerified=True, blobPath=receipt['pathname'], blobUrl=receipt['url'])
            output.with_suffix('.json').write_text(json.dumps(manifest, indent=2) + '\n')
            (BACKUPS / 'latest.json').write_text(json.dumps({'file':str(output),**manifest}, indent=2) + '\n')
            publish_health({'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(), 'encryptedSha256':digest, 'offServerVerified':True, 'restoreVerified':False})
            candidates = sorted(p for p in BACKUPS.glob('nextreport-*.tar.enc') if re.fullmatch(r'nextreport-\d{8}T\d{6}Z\.tar\.enc', p.name))
            for old in candidates[:-14]:
                old.unlink()
                old.with_suffix('.json').unlink(missing_ok=True)
            print('BACKUP SUCCEEDED: database/config encrypted and off-server ciphertext verified.')
            print('Local encrypted archive: ' + str(output))
        except Exception:
            print('BACKUP FAILED. Live database unchanged. Private diagnostic: ' + str(log_path))
            raise SystemExit(1)


if __name__ == '__main__':
    main()
