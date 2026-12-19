#!/usr/bin/env python3
"""Build and inspect the .net release without activating it or changing any user."""
import argparse
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import pwd
import re
import signal
import socket
import subprocess
import time

ROOT = Path('/opt/nextreport')
CONTROL = ROOT/'control'
ENVFILE = CONTROL/'production.hostinger.env'
NODE = '/opt/nextreport/node/bin/node'
TARGET = 'https://nextreport.net'
OLD_OWNER = 'nextreport.in@gmail.com'
NEW_OWNER = 'nextreport.net@gmail.com'
NOTIFICATIONS = ['CONTACT_NOTIFY_EMAILS', 'DEMO_NOTIFY_EMAILS', 'NEWSLETTER_NOTIFY_EMAILS', 'SUPPORT_NOTIFY_EMAILS', 'BILLING_NOTIFY_EMAILS', 'REPORTS_NOTIFY_EMAILS', 'SIGNUP_NOTIFY_EMAILS', 'SUBSCRIPTION_NOTIFY_EMAILS', 'TEMPLATE_NOTIFY_EMAILS']

class PreparationError(Exception):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def replacements(settings):
    changes = {key: TARGET for key in ['NEXTAUTH_URL', 'AUTH_URL', 'NEXT_PUBLIC_APP_URL', 'NEXTREPORT_APP_ORIGIN']}
    changes.update({key: NEW_OWNER for key in NOTIFICATIONS})
    changes['ADMIN_EMAILS'] = ','.join(dict.fromkeys([NEW_OWNER if item.strip().lower() == OLD_OWNER else item.strip() for item in settings.get('ADMIN_EMAILS', '').split(',') if item.strip()] + [NEW_OWNER]))
    if settings.get('SOCIAL_PROOF_USER_EMAIL', '').strip().lower() == OLD_OWNER:
        changes['SOCIAL_PROOF_USER_EMAIL'] = NEW_OWNER
    return changes


def render_settings(raw, changes):
    for key, value in changes.items():
        if not re.fullmatch(r'[A-Z_]+', key) or not re.fullmatch(r'[A-Za-z0-9@.,:/_-]*', value):
            raise PreparationError('Unexpected configuration value; no file changed.')
        pattern = r'(?m)^(?:export[ \t]+)?' + re.escape(key) + r'[ \t]*=.*$'
        raw = re.sub(pattern, '', raw)
        raw = raw.rstrip('\n') + '\n' + key + '="' + value + '"\n'
    return raw


def parse_settings(path):
    result = subprocess.run([NODE, '-e', 'process.stdout.write(JSON.stringify(require("node:util").parseEnv(require("node:fs").readFileSync(process.argv[1],"utf8"))))', str(path)], capture_output=True, timeout=20)
    if result.returncode:
        raise PreparationError('Private configuration parsing failed.')
    return json.loads(result.stdout)


def atomic(path, data, mode=0o600):
    temporary = path.with_name(path.name + '.' + str(os.getpid()) + '.tmp')
    fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY, mode)
    try:
        os.fchmod(fd, mode)
        with os.fdopen(fd, 'wb') as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


OWNER_CHECK = r'''
const {Client}=require(process.argv[1]);
(async()=>{
 const c=new Client({connectionString:process.env.DIRECT_URL||process.env.DATABASE_URL});
 await c.connect();
 try {
  await c.query('BEGIN READ ONLY');
  const existing=await c.query('SELECT id,"authVersion",("passwordHash" IS NOT NULL) AS "hasPassword" FROM "User" WHERE lower(email)=$1',[process.argv[2]]);
  const destination=await c.query('SELECT count(*)::int AS count FROM "User" WHERE lower(email)=$1',[process.argv[3]]);
  if(existing.rows.length!==1||destination.rows[0].count!==0)throw Error('Owner identity needs review');
  const owner=existing.rows[0];
  const counts=await c.query(`SELECT
   (SELECT count(*)::int FROM "Client" WHERE "userId"=$1) AS clients,
   (SELECT count(*)::int FROM "Account" WHERE "userId"=$1 AND provider='google') AS "googleIdentities",
   (SELECT count(*)::int FROM "Report" r JOIN "Client" c ON c.id=r."clientId" WHERE c."userId"=$1) AS reports,
   (SELECT count(*)::int FROM "EmailDelivery" WHERE status='SENDING') AS "sendingEmails"`,[owner.id]);
  await c.query('COMMIT');
  process.stdout.write(JSON.stringify({...owner,...counts.rows[0]}));
 }finally{await c.end()}
})().catch(()=>process.exit(1));
'''


def staging_checks(port=3002):
    for path in ['/', '/login', '/privacy', '/terms', '/sitemap.xml', '/robots.txt']:
        connection = http.client.HTTPConnection('127.0.0.1', port, timeout=10)
        try:
            connection.request('GET', path, headers={'Host': 'nextreport.net', 'X-Forwarded-Proto': 'https'})
            response = connection.getresponse()
            body = response.read(3000000).decode(errors='replace')
            if response.status != 200 or 'nextreport.net' not in body:
                raise PreparationError('A staged page or canonical-domain check failed.')
        finally:
            connection.close()
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=10)
    try:
        connection.request('POST', '/api/payments/webhook', body='{}', headers={'Host': 'nextreport.net', 'X-Forwarded-Proto': 'https', 'Content-Type': 'application/json'})
        response = connection.getresponse()
        if response.status != 400 or json.loads(response.read()).get('error') != 'Signature mismatch':
            raise PreparationError('Payment webhook must reject an unsigned request before processing any event.')
    finally:
        connection.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit', required=True)
    args = parser.parse_args()
    if os.geteuid() != 0 or not re.fullmatch(r'[a-f0-9]{40}', args.commit):
        raise PreparationError('Use the Hostinger root console and a full tested commit SHA.')
    os.umask(0o077)
    locks = []
    for name in ['github-deployment.lock', 'deployment.lock']:
        lock = (CONTROL/name).open('a')
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        locks.append(lock)
    for path in [Path('/etc/nginx/sites-available/nextreport-net'), Path('/etc/ssl/nextreport-net/origin.pem'), Path('/etc/ssl/nextreport-net/origin.key')]:
        if not path.is_file():
            raise PreparationError('Finish .net HTTPS preparation before building this release.')
    if 'Migration is not active yet.' not in Path('/etc/nginx/sites-available/nextreport-net').read_text():
        raise PreparationError('The .net site is not in the expected preparation state.')
    settings = parse_settings(ENVFILE)
    if settings.get('NEXTAUTH_URL', '').rstrip('/') != 'https://nextreport.in':
        raise PreparationError('The current canonical origin is not the expected .in origin.')
    if not settings.get('RESEND_API_KEY') or not settings.get('RAZORPAY_WEBHOOK_SECRET'):
        raise PreparationError('Existing sender or payment webhook configuration is missing.')
    raw = ENVFILE.read_text()
    original_hash = digest(ENVFILE.read_bytes())
    prepared = CONTROL/('net-' + args.commit + '.env')
    state = CONTROL/('net-' + args.commit + '.json')
    release = ROOT/'releases'/args.commit
    if release.exists() or release.is_symlink() or prepared.exists() or state.exists():
        raise PreparationError('A prepared release or state already exists. Preserve it and inspect before retrying.')
    next_settings = {**settings, **replacements(settings)}
    atomic(prepared, render_settings(raw, replacements(settings)).encode())
    if parse_settings(prepared) != next_settings:
        raise PreparationError('Prepared settings did not preserve all unrelated values. Live settings are unchanged.')
    account = pwd.getpwnam('nextreport')
    logpath = CONTROL/('net-stage-' + args.commit[:12] + '.log')
    with logpath.open('x') as log:
        def run(command, *, env=None, cwd=ROOT, timeout=300, capture=False):
            result = subprocess.run(['/usr/sbin/runuser', '-u', 'nextreport', '--', *command], cwd=cwd, env=env or {**os.environ, 'PATH': '/opt/nextreport/node/bin:/usr/bin:/bin'}, stdout=subprocess.PIPE if capture else log, stderr=log, timeout=timeout)
            if result.returncode:
                raise PreparationError('A preparation check failed. Private log: ' + str(logpath))
            return result.stdout
        print('Checking backup/restore freshness...', flush=True)
        run(['/usr/bin/python3', str(ROOT/'ops/backup-gate.py')])
        with socket.socket() as probe:
            probe.bind(('127.0.0.1', 3002))
        release.mkdir(mode=0o755)
        os.chown(release, account.pw_uid, account.pw_gid)
        print('Loading the pinned revision and locked dependencies...', flush=True)
        run(['git', 'clone', '--no-checkout', 'https://github.com/nextreport-app/NRE.git', str(release)])
        run(['git', '-C', str(release), 'checkout', '--detach', args.commit])
        if (release/'.git/HEAD').read_text().strip() != args.commit:
            raise PreparationError('Release identity mismatch.')
        run(['/opt/nextreport/node/bin/npm', '--prefix', str(release), 'ci', '--no-audit', '--no-fund'], cwd=release, timeout=600)
        env = {**os.environ, **next_settings, 'PATH': '/opt/nextreport/node/bin:/usr/bin:/bin', 'NEXT_TELEMETRY_DISABLED': '1', 'PGOPTIONS': '-c default_transaction_read_only=on'}
        env['NODE_OPTIONS'] = '--max-old-space-size=4096'
        print('Checking migration status and the existing owner identity (read-only)...', flush=True)
        run([NODE, str(release/'node_modules/prisma/build/index.js'), 'migrate', 'status'], env=env, cwd=release)
        owner = json.loads(run([NODE, '-e', OWNER_CHECK, str(release/'node_modules/pg'), OLD_OWNER, NEW_OWNER], env=env, cwd=release, capture=True))
        print('Building .net without changing the live environment...', flush=True)
        run([NODE, str(release/'node_modules/next/dist/bin/next'), 'build', '--webpack'], env=env, cwd=release, timeout=1200)
        if not (release/'.next/BUILD_ID').is_file():
            raise PreparationError('Built release verification failed.')
        print('Checking the release on a temporary loopback-only listener...', flush=True)
        server = subprocess.Popen(['/usr/sbin/runuser', '-u', 'nextreport', '--', NODE, str(release/'node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '3002'], cwd=release, env=env, stdout=log, stderr=log, start_new_session=True)
        try:
            for attempt in range(60):
                try:
                    staging_checks()
                    break
                except (OSError, http.client.HTTPException, PreparationError):
                    if server.poll() is not None or attempt == 59:
                        raise PreparationError('Staged readiness did not pass. Private log: ' + str(logpath))
                    time.sleep(1)
        finally:
            if server.poll() is None:
                os.killpg(server.pid, signal.SIGTERM)
                try:
                    server.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    os.killpg(server.pid, signal.SIGKILL)
                    server.wait(timeout=5)
        if digest(ENVFILE.read_bytes()) != original_hash:
            raise PreparationError('Live settings changed during preparation; review before any cutover.')
        atomic(state, (json.dumps({'commit': args.commit, 'originalEnvHash': original_hash, 'preparedEnvHash': digest(prepared.read_bytes()), 'owner': owner, 'release': str(release), 'status': 'prepared-only'}, indent=2)+'\n').encode())
    print('NET RELEASE PREPARED. Staged pages, canonical URLs and unsigned-webhook rejection passed.')
    print('Owner: existing account found; new email unused. User ID and data remain unchanged.')
    print('Existing Google identities: ' + str(owner['googleIdentities']) + '; clients: ' + str(owner['clients']) + '; reports: ' + str(owner['reports']))
    print('Live .in service, production environment, Nginx, database and emails were not changed.')

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('STOP: ' + (str(error) if isinstance(error, PreparationError) else type(error).__name__) + '. No live activation was attempted.')
        raise SystemExit(1)
