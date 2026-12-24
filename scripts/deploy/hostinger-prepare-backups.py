#!/usr/bin/env python3
"""Install encrypted backup tooling without enabling or running backup/cleanup jobs."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import urllib.request

HASHES = {
  "hostinger-backup.py": {
    "sha256": "a538ccd8351f251260dd205d1b45babd33d48e19a1a1e9cd53162dcaf02b89c6",
    "target": "backup.py"
  },
  "hostinger-backup-crypto.cjs": {
    "sha256": "d7d824de76ca919dab22fa19ea728dd88654b6b00d785b30e7b2db0854f62a06",
    "target": "backup-crypto.cjs"
  },
  "hostinger-backup-store.mjs": {
    "sha256": "745a2a0a0edec80f25dc5c31b67c66338df8ba43f5c90d25e1c6e49a27d1f6df",
    "target": "backup-store.mjs"
  },
  "hostinger-backup-restore.py": {
    "sha256": "8c21c810a88010647230f73ce5b5b15d4e549d209386c212df7a3611397f1369",
    "target": "backup-restore.py"
  },
  "hostinger-backup-gate.py": {
    "sha256": "667d280b1a87f3a4f2026fdb6c86c6de045b31db74570fa7d45d9f42f032d336",
    "target": "backup-gate.py"
  }
}
SERVICE = '''[Unit]
Description=NextReport encrypted database and configuration backup
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=root
WorkingDirectory=/opt/nextreport/ops
ExecStart=/usr/bin/python3 /opt/nextreport/ops/backup.py
ExecStartPost=/usr/bin/python3 /opt/nextreport/ops/backup-restore.py
TimeoutStartSec=30min
Nice=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/root/nextreport-backups /opt/nextreport/home /var/lib/nextreport-backup
UMask=0077
'''
TIMER = '''[Unit]
Description=Daily NextReport encrypted backup

[Timer]
OnCalendar=*-*-* 02:00:00 UTC
AccuracySec=1min
Persistent=true
Unit=nextreport-backup.service

[Install]
WantedBy=timers.target
'''


def write_private(path, text, mode):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
    os.fchmod(fd, mode)
    with os.fdopen(fd, 'w') as f:
        f.write(text)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit', required=True)
    args = parser.parse_args()
    if os.geteuid() != 0 or not re.fullmatch('[a-f0-9]{40}', args.commit):
        raise SystemExit('STOP: use the root console and a full source commit SHA.')
    control = Path('/opt/nextreport/control')
    if not (control / 'production.hostinger.env').is_file():
        raise SystemExit('STOP: application configuration is missing.')
    ops = Path('/opt/nextreport/ops')
    service = Path('/etc/systemd/system/nextreport-backup.service')
    timer = service.with_suffix('.timer')
    gate = Path('/etc/systemd/system/nextreport-cleanup.service.d/backup.conf')
    for path in [service,timer,gate,*[ops / item['target'] for item in HASHES.values()]]:
        if path.exists() or path.is_symlink():
            raise SystemExit('STOP: backup tooling already exists; no files replaced.')
    contents = {}
    for name, info in HASHES.items():
        url = f'https://raw.githubusercontent.com/nextreport-app/NRE/{args.commit}/scripts/deploy/{name}'
        try:
            with urllib.request.urlopen(url, timeout=60) as response:
                raw = response.read(200000)
        except Exception:
            raise SystemExit('STOP: could not download backup tooling; no jobs enabled.')
        if hashlib.sha256(raw).hexdigest() != info['sha256']:
            raise SystemExit('STOP: backup tooling checksum mismatch.')
        contents[info['target']] = raw.decode()
    ops.mkdir(mode=0o755, exist_ok=True)
    ops.chmod(0o755)
    backups = Path('/root/nextreport-backups')
    backups.mkdir(mode=0o700, exist_ok=True)
    backups.chmod(0o700)
    status_dir = Path('/var/lib/nextreport-backup')
    status_dir.mkdir(mode=0o755, exist_ok=True)
    status_dir.chmod(0o755)
    gate.parent.mkdir(mode=0o755, exist_ok=True)
    gate.parent.chmod(0o755)
    key = control / 'backup-encryption.key'
    if key.exists():
        if key.is_symlink() or not re.fullmatch('[a-f0-9]{64}', key.read_text().strip()):
            raise SystemExit('STOP: existing backup recovery key needs review.')
        key.chmod(0o600)
    else:
        write_private(key, secrets.token_hex(32) + '\n', 0o600)
    for name, text in contents.items():
        write_private(ops / name, text, 0o644)
    write_private(service, SERVICE, 0o644)
    write_private(timer, TIMER, 0o644)
    write_private(gate, '[Service]\nExecStartPre=/usr/bin/python3 /opt/nextreport/ops/backup-gate.py\n', 0o644)
    print('Backup tooling prepared. Recovery key saved privately; its value was not displayed.')
    print('Daily schedule: 02:00 UTC. Timer NOT enabled; no backup or cleanup run.')
    print('Next: create and verify a backup, rehearse restore, and save the recovery key off-server.')


if __name__ == '__main__':
    main()
