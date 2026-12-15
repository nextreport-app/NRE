#!/usr/bin/env python3
"""Stage a pinned release without changing the running service or running migrations."""
import argparse
import json
import os
from pathlib import Path
import pwd
import re
import subprocess

NODE = '/opt/nextreport/node/bin/node'
REPOSITORY = 'https://github.com/nextreport-app/NRE.git'


def commands(release, commit):
    return [
        ('Download code', ['git', 'clone', '--no-checkout', REPOSITORY, str(release)]),
        ('Select tested commit', ['git', '-C', str(release), 'checkout', '--detach', commit]),
        ('Install locked dependencies', ['/opt/nextreport/node/bin/npm', '--prefix', str(release), 'ci', '--no-audit', '--no-fund']),
        ('Check database migration status without applying changes', [NODE, str(release / 'node_modules/prisma/build/index.js'), 'migrate', 'status']),
        ('Build without migrations', [NODE, str(release / 'node_modules/next/dist/bin/next'), 'build', '--webpack']),
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit', required=True)
    args = parser.parse_args()
    if not re.fullmatch('[a-f0-9]{40}', args.commit):
        raise SystemExit('STOP: use a full commit SHA.')
    if os.geteuid() != 0:
        raise SystemExit('STOP: use the Hostinger root console.')
    control = Path('/opt/nextreport/control')
    parsed = subprocess.run([NODE, '-e', 'process.stdout.write(JSON.stringify(require("node:util").parseEnv(require("node:fs").readFileSync(process.argv[1],"utf8"))))', str(control / 'production.hostinger.env')], capture_output=True, text=True)
    if parsed.returncode:
        raise SystemExit('STOP: private configuration could not be parsed.')
    settings = json.loads(parsed.stdout)
    if any(re.search(r'\[(SENSITIVE|REDACTED|YOUR-PASSWORD)\]', v, re.I) for v in settings.values()):
        raise SystemExit('STOP: unresolved placeholders.')
    account = pwd.getpwnam('nextreport')
    parent = Path('/opt/nextreport/releases')
    parent.mkdir(mode=0o755, exist_ok=True)
    release = parent / args.commit
    if release.exists() or release.is_symlink():
        raise SystemExit('STOP: release already exists; preserved without changes.')
    release.mkdir(mode=0o755)
    os.chown(release, account.pw_uid, account.pw_gid)
    log_path = control / ('stage-' + args.commit[:12] + '.log')
    fd = os.open(log_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w') as log:
        for index, (label, command) in enumerate(commands(release, args.commit)):
            print(label + '...', flush=True)
            env = {**os.environ, 'PATH': '/opt/nextreport/node/bin:/usr/bin:/bin'}
            if index >= 3:
                env.update(settings)
                env.update(NEXT_TELEMETRY_DISABLED='1', NODE_OPTIONS='--max-old-space-size=4096', PGOPTIONS='-c default_transaction_read_only=on')
            try:
                result = subprocess.run(['/usr/sbin/runuser', '-u', 'nextreport', '--', *command], cwd=str(release), env=env, stdout=log, stderr=log, timeout=900 if index == 4 else 300)
                if result.returncode:
                    raise RuntimeError()
            except (OSError, RuntimeError, subprocess.TimeoutExpired):
                raise SystemExit('STAGING FAILED. Live app unchanged. Private log: ' + str(log_path))
    if not (release / '.next/BUILD_ID').is_file() or (release / '.git/HEAD').read_text().strip() != args.commit:
        raise SystemExit('STOP: release verification failed. Live app unchanged.')
    print('RELEASE BUILD SUCCEEDED. Live app unchanged.')
    print('Release: ' + str(release))


if __name__ == '__main__':
    main()
