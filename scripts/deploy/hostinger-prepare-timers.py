#!/usr/bin/env python3
"""Prepare timer units only: never reload, enable or start systemd services."""
import argparse
import hashlib
import os
from pathlib import Path

RUNNER_SHA256 = '847c357c82a9e8175d8625fba958c5604910a6d53e0e6ad2c4101cbfb59b9e99'
CALENDARS = {
    'scheduler': '*-*-* *:00/5:00 UTC',
    'monitoring': '*-*-* *:17:00 UTC',
    'cleanup': '*-*-* 04:00:00 UTC',
    'trials': '*-*-* 09:00:00 UTC',
    'digest': '*-*-* 18:30:00 UTC',
    'crm': '*-*-* 05:15:00 UTC',
}


def files(runner):
    output = {'opt/nextreport/ops/cron-runner.mjs': runner}
    for job, calendar in CALENDARS.items():
        base = f'etc/systemd/system/nextreport-{job}'
        output[base + '.service'] = f'''[Unit]
Description=NextReport {job} job
After=network-online.target nextreport.service
Wants=network-online.target
Requires=nextreport.service

[Service]
Type=oneshot
User=nextreport
Group=nextreport
WorkingDirectory=/opt/nextreport/source
EnvironmentFile=/opt/nextreport/control/production.hostinger.env
ExecStart=/opt/nextreport/node/bin/node /opt/nextreport/ops/cron-runner.mjs {job}
TimeoutStartSec=25min
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
UMask=0077
'''
        output[base + '.timer'] = f'''[Unit]
Description=NextReport {job} timer

[Timer]
OnCalendar={calendar}
AccuracySec=30s
Persistent=false
Unit=nextreport-{job}.service

[Install]
WantedBy=timers.target
'''
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--install', action='store_true')
    group.add_argument('--output-dir', type=Path, help='Generate files in an isolated directory for review')
    args = parser.parse_args()
    runner_path = Path(__file__).with_name('hostinger-cron-runner.mjs')
    raw = runner_path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != RUNNER_SHA256:
        raise SystemExit('STOP: timer runner checksum mismatch.')
    if args.install:
        if os.geteuid() != 0:
            raise SystemExit('STOP: use the Hostinger root console.')
        for required in ['/opt/nextreport/control/production.hostinger.env', '/etc/systemd/system/nextreport.service']:
            if not Path(required).is_file():
                raise SystemExit('STOP: application setup is incomplete.')
    root = Path('/') if args.install else args.output_dir
    targets = {root / name: contents for name, contents in files(raw.decode()).items()}
    for path in targets:
        if path.exists() or path.is_symlink():
            raise SystemExit('STOP: target already exists: ' + str(path))
    # This directory contains public executable code, never credentials.
    # Explicit chmod avoids root's secret-file umask blocking the app user.
    operations = root / 'opt/nextreport/ops'
    operations.mkdir(parents=True, exist_ok=True, mode=0o755)
    operations.chmod(0o755)
    for path, contents in targets.items():
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
        os.fchmod(fd, 0o644)
        with os.fdopen(fd, 'w') as handle:
            handle.write(contents)
    print('Prepared 6 timer/service pairs and their runner.')
    print('No jobs run, enabled or scheduled. No systemd reload performed.')
    print('Before activation: disable duplicate GitHub/Vercel schedulers, verify integrations and review due deliveries.')


if __name__ == '__main__':
    main()
