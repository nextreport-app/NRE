#!/usr/bin/env python3
"""Activate an already built release, or roll back, without changing the database."""
import argparse
import datetime
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess

ROOT = Path('/opt/nextreport')
CONTROL = ROOT / 'control'
OVERRIDE = Path('/etc/systemd/system/nextreport.service.d/release.conf')
STATE = CONTROL / 'deployment-current.json'


def atomic(path, text, mode):
    temporary = path.with_name(path.name + '.' + str(os.getpid()) + '.tmp')
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
    os.fchmod(fd, mode)
    with os.fdopen(fd, 'w') as f:
        f.write(text)
    os.replace(temporary, path)


def release_configuration(path):
    return '[Service]\nWorkingDirectory=' + str(path) + '\nExecStart=\nExecStart=/opt/nextreport/node/bin/node ' + str(path / 'node_modules/next/dist/bin/next') + ' start --hostname 127.0.0.1 --port 3001\n'


def apply(text):
    if text is None:
        OVERRIDE.unlink(missing_ok=True)
    else:
        OVERRIDE.parent.mkdir(mode=0o755, exist_ok=True)
        atomic(OVERRIDE, text, 0o644)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--commit')
    group.add_argument('--rollback', action='store_true')
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise SystemExit('STOP: use the root console.')
    os.umask(0o077)
    lock = (CONTROL / 'deployment.lock').open('a')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit('STOP: another activation is running.')
    previous = OVERRIDE.read_text() if OVERRIDE.exists() else None
    if args.rollback:
        if not STATE.is_file():
            raise SystemExit('STOP: no prior activation is recorded; current release unchanged.')
        state = json.loads(STATE.read_text())
        target = state['previousOverride']
    else:
        if not re.fullmatch('[a-f0-9]{40}', args.commit):
            raise SystemExit('STOP: use a full commit SHA.')
        release = ROOT / 'releases' / args.commit
        if release.is_symlink() or not (release / '.next/BUILD_ID').is_file() or (release / '.git/HEAD').read_text().strip() != args.commit:
            raise SystemExit('STOP: target is not the requested built release.')
        target = release_configuration(release)
    if target == previous:
        print('Requested release is already active; no restart performed.')
        return
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    log_path = CONTROL / ('activation-' + stamp + '.log')
    with log_path.open('x') as log:
        def restart():
            subprocess.run(['systemctl','daemon-reload'],check=True,stdout=log,stderr=log,timeout=30)
            subprocess.run(['systemctl','restart','nextreport'],check=True,stdout=log,stderr=log,timeout=120)
            subprocess.run(['/usr/bin/python3',str(ROOT / 'ops/wait-ready.py')],check=True,stdout=log,stderr=log,timeout=75)
        try:
            apply(target)
            restart()
        except Exception:
            try:
                apply(previous)
                restart()
                print('ACTIVATION FAILED; prior running configuration restored. Private log: ' + str(log_path))
            except Exception:
                print('ROLLBACK NEEDS ATTENTION. Private log: ' + str(log_path))
            raise SystemExit(1)
    atomic(STATE,json.dumps({'activatedAt':stamp,'commit':args.commit if not args.rollback else None,'previousOverride':target if args.rollback else previous,'activeOverride':target},indent=2)+'\n',0o600)
    print('ROLLBACK SUCCEEDED.' if args.rollback else 'RELEASE ACTIVATED: ' + args.commit)
    print('Homepage/login checks passed. No migrations or database restore performed.')


if __name__ == '__main__':
    main()
