#!/usr/bin/env python3
"""Readiness check for the loopback-only NextReport listener; no credentials needed."""
import time
import urllib.request


def wait_ready(timeout=60):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            for path in ['/', '/login']:
                request = urllib.request.Request('http://127.0.0.1:3001' + path, headers={'Host':'nextreport.net'})
                with urllib.request.urlopen(request, timeout=5) as response:
                    if response.status != 200:
                        raise RuntimeError()
            return True
        except Exception:
            time.sleep(1)
    return False


if __name__ == '__main__':
    if not wait_ready():
        raise SystemExit('NextReport did not become ready on its local listener.')
    print('NextReport homepage and login are ready.')
