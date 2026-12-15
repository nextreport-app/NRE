#!/usr/bin/python3
"""Restricted sudo target: stage and activate only the current public GitHub main SHA."""
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.request

OPS = Path('/opt/nextreport/ops')
CONTROL = Path('/opt/nextreport/control')
MAIN = 'https://api.github.com/repos/nextreport-app/NRE/git/ref/heads/main'


def main_revision():
    request = urllib.request.Request(MAIN,headers={'User-Agent':'NextReport-Hostinger-Deployment','Accept':'application/vnd.github+json'})
    with urllib.request.urlopen(request,timeout=30) as response:
        value = json.load(response)
    sha = value['object']['sha']
    if not re.fullmatch('[a-f0-9]{40}',sha):
        raise ValueError('Invalid main revision.')
    return sha


def main():
    if os.geteuid() != 0 or os.environ.get('SUDO_USER') != 'nextreport-deploy':
        raise SystemExit('STOP: use the restricted deployment account.')
    if len(sys.argv) != 2 or not re.fullmatch('[a-f0-9]{40}',sys.argv[1]):
        raise SystemExit('STOP: a single full commit SHA is required.')
    commit = sys.argv[1]
    os.umask(0o077)
    lock = (CONTROL / 'github-deployment.lock').open('a')
    fcntl.flock(lock, fcntl.LOCK_EX)
    try:
        if main_revision() != commit:
            print('SKIPPED: this commit is no longer the current main revision.')
            return
        release = Path('/opt/nextreport/releases') / commit
        if release.exists():
            if not (release / '.next/BUILD_ID').is_file() or (release / '.git/HEAD').read_text().strip() != commit:
                raise RuntimeError('Existing release is incomplete; operator review is required.')
        else:
            subprocess.run(['/usr/bin/python3',str(OPS / 'stage-release.py'),'--commit',commit],check=True,timeout=1800)
        if main_revision() != commit:
            print('SKIPPED activation: a newer main commit will deploy next.')
            return
        subprocess.run(['/usr/bin/python3',str(OPS / 'activate-release.py'),'--commit',commit],check=True,timeout=300)
    except Exception:
        raise SystemExit('Deployment did not complete. Inspect the private Hostinger staging/activation logs; no credentials displayed.')
    finally:
        lock.close()


if __name__ == '__main__':
    main()
