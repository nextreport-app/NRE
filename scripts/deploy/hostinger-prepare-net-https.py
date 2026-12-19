#!/usr/bin/env python3
"""Prepare .net TLS only. Do not change the live .in app, email or canonical origin."""
import fcntl
import http.client
import os
from pathlib import Path
import socket
import ssl
import subprocess
import sys
import tempfile
import time

TRANSFER = Path('/home/nextreport-transfer/domain-migration')
CERTDIR = Path('/etc/ssl/nextreport-net')
SITE = Path('/etc/nginx/sites-available/nextreport-net')
LINK = Path('/etc/nginx/sites-enabled/nextreport-net')
MARKER = 'NextReport .net HTTPS is prepared. Migration is not active yet.'
CONFIG = '''# NextReport .net TLS preparation. Live .in configuration is untouched.
server {
    listen 80;
    listen [::]:80;
    server_name nextreport.net www.nextreport.net;
    return 301 https://nextreport.net$request_uri;
}
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name nextreport.net www.nextreport.net;
    ssl_certificate /etc/ssl/nextreport-net/origin.pem;
    ssl_certificate_key /etc/ssl/nextreport-net/origin.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    add_header X-Robots-Tag "noindex, nofollow" always;
    add_header Cache-Control "no-store" always;
    add_header Retry-After "3600" always;
    default_type text/plain;
    return 503 "NextReport .net HTTPS is prepared. Migration is not active yet.\\n";
}
'''

class PreparationError(Exception):
    pass


def command(args, data=None):
    result = subprocess.run(args, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    if result.returncode:
        raise PreparationError('A certificate or Nginx check failed. No private material displayed.')
    return result.stdout


def validate(cert, key):
    if not cert or len(cert) > 65536 or not key or len(key) > 65536:
        raise PreparationError('Certificate or key file is missing, empty or unexpectedly large.')
    command(['openssl', 'x509', '-checkend', '86400', '-noout'], cert)
    for host in ['nextreport.net', 'www.nextreport.net']:
        # checkhost exit behavior varies with OpenSSL versions. Inspect the safe result too.
        output = command(['openssl', 'x509', '-checkhost', host, '-noout'], cert)
        if b'does match certificate' not in output:
            raise PreparationError('Certificate does not cover both .net hostnames.')
    public = command(['openssl', 'x509', '-pubkey', '-noout'], cert)
    actual = command(['openssl', 'pkey', '-passin', 'pass:', '-pubout'], key)
    if public != actual:
        raise PreparationError('Certificate and private key do not match.')


def atomic(path, data, mode):
    fd, name = tempfile.mkstemp(prefix='.nextreport-', dir=path.parent)
    try:
        os.fchmod(fd, mode)
        with os.fdopen(fd, 'wb') as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def check_live():
    conn = http.client.HTTPConnection('127.0.0.1', 3001, timeout=15)
    try:
        conn.request('GET', '/', headers={'Host': 'nextreport.in'})
        if conn.getresponse().status not in range(200, 400):
            raise PreparationError('Existing application readiness check failed.')
    finally:
        conn.close()


def check_prepared(cert):
    # Compare the exact selected certificate over a local SNI handshake.
    # Public chain verification remains Cloudflare Full (strict)'s responsibility.
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    expected = ssl.PEM_cert_to_DER_cert(cert.decode('ascii').strip())
    for host in ['nextreport.net', 'www.nextreport.net']:
        with socket.create_connection(('127.0.0.1', 443), timeout=15) as raw:
            with context.wrap_socket(raw, server_hostname=host) as channel:
                if channel.getpeercert(binary_form=True) != expected:
                    raise PreparationError('Nginx did not serve the selected .net certificate.')
                channel.sendall(('GET / HTTP/1.1\r\nHost: ' + host + '\r\nConnection: close\r\n\r\n').encode())
                response = http.client.HTTPResponse(channel)
                response.begin()
                if response.status != 503 or MARKER.encode() not in response.read(8192):
                    raise PreparationError('The .net preparation response did not match.')


def main():
    if os.geteuid() != 0:
        raise PreparationError('Run in the Hostinger root console.')
    os.umask(0o077)
    lock = open('/opt/nextreport/control/deployment.lock', 'a')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    certfile, keyfile = TRANSFER/'nextreport-net-origin.pem', TRANSFER/'nextreport-net-origin.key'
    if not certfile.is_file() or not keyfile.is_file() or certfile.is_symlink() or keyfile.is_symlink():
        raise PreparationError('Upload both certificate files using the earlier PowerShell commands first.')
    # Restrict temporary uploaded material before reading it.
    os.chmod(certfile, 0o600)
    os.chmod(keyfile, 0o600)
    cert, key = certfile.read_bytes(), keyfile.read_bytes()
    validate(cert, key)
    check_live()
    command(['nginx', '-t'])
    if SITE.exists() or SITE.is_symlink() or LINK.exists() or LINK.is_symlink() or CERTDIR.exists() or CERTDIR.is_symlink():
        raise PreparationError('A .net site or certificate directory already exists; inspect before replacing it.')
    # Avoid duplicate server_name registrations in other Nginx configuration files.
    existing = command(['nginx', '-T']).decode('utf8', errors='replace')
    import re
    if any(re.search(r'(?<![\w.-])(?:www\.)?nextreport\.net(?![\w.-])', line)
           for line in existing.splitlines() if re.match(r'\s*server_name\s', line)):
        raise PreparationError('Another .net server block already exists; no changes made.')
    try:
        CERTDIR.mkdir(mode=0o700)
        atomic(CERTDIR/'origin.pem', cert, 0o644)
        atomic(CERTDIR/'origin.key', key, 0o600)
        atomic(SITE, CONFIG.encode(), 0o644)
        LINK.symlink_to(SITE)
        command(['nginx', '-t'])
        command(['systemctl', 'reload', 'nginx'])
        for attempt in range(10):
            try:
                check_prepared(cert)
                break
            except (OSError, PreparationError):
                if attempt == 9:
                    raise
                time.sleep(0.5)
        check_live()
    except Exception:
        # Restore the original Nginx configuration; keep certificates for private diagnosis.
        if LINK.is_symlink() and LINK.resolve() == SITE:
            LINK.unlink()
        if SITE.exists() and SITE.read_text() == CONFIG:
            SITE.unlink()
        try:
            command(['nginx', '-t'])
            command(['systemctl', 'reload', 'nginx'])
        except Exception:
            raise PreparationError('Preparation failed and rollback needs attention. Check nginx -t locally.')
        raise PreparationError('Preparation failed. Original Nginx configuration restored; private files retained.')
    certfile.unlink()
    keyfile.unlink()
    print('NET HTTPS PREPARED. Both SNI hosts checked; live .in app healthy.')
    print('Uploaded transfer copies removed. Private key is root-only under /etc/ssl/nextreport-net/.')
    print('A 503 preparation page on .net is expected. No app restart, canonical switch, jobs or emails.')

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('STOP: ' + (str(error) if isinstance(error, PreparationError) else type(error).__name__))
        sys.exit(1)
