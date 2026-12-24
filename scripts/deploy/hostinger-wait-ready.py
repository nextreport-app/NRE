#!/usr/bin/env python3
"""Readiness check for the loopback-only NextReport listener; no credentials needed."""
import time
import urllib.request


class NoRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # A redirect from /login to a working homepage is not readiness.
        return None


def wait_ready(timeout=60):
    listener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirects())
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            for path in ['/', '/login']:
                request = urllib.request.Request('http://127.0.0.1:3001' + path, headers={'Host':'nextreport.net'})
                with listener.open(request, timeout=5) as response:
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
