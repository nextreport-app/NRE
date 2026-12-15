#!/usr/bin/env python3
"""Forced SSH command: accepts only a full SHA deployment request, never a shell."""
import os
import re
import subprocess


def requested_commit(command):
    match = re.fullmatch(r'deploy ([a-f0-9]{40})', command or '')
    if not match:
        raise ValueError('Only deploy <full-main-commit> is accepted.')
    return match.group(1)


if __name__ == '__main__':
    try:
        commit = requested_commit(os.environ.get('SSH_ORIGINAL_COMMAND'))
    except ValueError:
        raise SystemExit('Only a pinned main-branch deployment request is allowed.')
    result = subprocess.run(['/usr/bin/sudo','-n','/opt/nextreport/ops/github-deploy-root.py',commit])
    raise SystemExit(result.returncode)
