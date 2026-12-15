#!/usr/bin/env python3
"""Prevent report cleanup unless a recent off-server backup also passed restore rehearsal."""
import datetime
import json
from pathlib import Path


def healthy(state, now=None):
    try:
        now = now or datetime.datetime.now(datetime.timezone.utc)
        age = (now - datetime.datetime.fromisoformat(state['createdAt'])).total_seconds()
        digest = state['encryptedSha256']
        return (state.get('offServerVerified') is True and state.get('restoreVerified') is True
                and len(digest) == 64 and state.get('restoredSha256') == digest and 0 <= age <= 8 * 3600)
    except (ValueError, KeyError, TypeError):
        return False


if __name__ == '__main__':
    try:
        state = json.loads(Path('/var/lib/nextreport-backup/status.json').read_text())
    except Exception:
        state = {}
    if not healthy(state):
        raise SystemExit('Cleanup blocked: a recent verified off-server backup and restore check are required.')
    print('Backup/restore freshness gate passed.')
