#!/usr/bin/env python3
"""Activate the already tested .net release, preserving identity, legacy callbacks and rollback."""
import argparse
import datetime
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import time
import urllib.error
import urllib.request

ROOT = Path('/opt/nextreport')
CONTROL = ROOT/'control'
OPS = ROOT/'ops'
ENVFILE = CONTROL/'production.hostinger.env'
OVERRIDE = Path('/etc/systemd/system/nextreport.service.d/release.conf')
SITE_IN = Path('/etc/nginx/sites-available/nextreport')
SITE_NET = Path('/etc/nginx/sites-available/nextreport-net')
ENABLED = Path('/etc/nginx/sites-enabled')
COMMIT = '6c84273b060452258bd1b3ac838a5b46bc52603b'
PREVIOUS = '24fb8f4a107fd2f0281aa8c0043cb769e701e036'
NODE = '/opt/nextreport/node/bin/node'
OLD_OWNER = 'nextreport.in@gmail.com'
NEW_OWNER = 'nextreport.net@gmail.com'
JOBS = ['scheduler', 'monitoring', 'cleanup', 'trials', 'digest', 'crm', 'backup']
LEGACY_ENDPOINTS = ['/api/payments/webhook', '/api/meta/data-deletion', '/api/social/meta/data-deletion', '/api/internal/quality-incidents', '/api/internal/quality-recovery']
UPSTREAM = '''        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host nextreport.net;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
        proxy_buffering off;
'''
OLD_SITE = '''server {
    listen 80;
    listen [::]:80;
    server_name nextreport.in www.nextreport.in;
    return 301 https://nextreport.in$request_uri;
}
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name nextreport.in www.nextreport.in;
    ssl_certificate /etc/ssl/nextreport/origin.pem;
    ssl_certificate_key /etc/ssl/nextreport/origin.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 50m;
    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
        proxy_buffering off;
    }
}
'''
OPERATIONS = {
    'hostinger-cron-runner.mjs': ('cron-runner.mjs', 'a7153de55aecb0e3290f0f1ef1054360383601911721555713a3e36b38522fcc'),
    'hostinger-wait-ready.py': ('wait-ready.py', '055c90f9de50a29b4cbf65e2807d5aed33a448850608e25d8f3eba04e44ebe71'),
}
BACKUP_HASH = '6daba3541437b5b118b8d484ffb9f957d41f28b974625736b809933ea56406e1'

class CutoverError(Exception):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def atomic(path, data, mode):
    temp = path.with_name(path.name + '.' + str(os.getpid()) + '.tmp')
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
    try:
        os.fchmod(fd, mode)
        with os.fdopen(fd, 'wb') as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def site_configurations():
    tls = '''    listen 443 ssl;
    listen [::]:443 ssl;
    ssl_certificate /etc/ssl/nextreport-net/origin.pem;
    ssl_certificate_key /etc/ssl/nextreport-net/origin.key;
    ssl_protocols TLSv1.2 TLSv1.3;
'''
    net = '''server {
    listen 80;
    listen [::]:80;
    server_name nextreport.net www.nextreport.net;
    return 308 https://nextreport.net$request_uri;
}
server {
    server_name www.nextreport.net;
''' + tls + '''    return 308 https://nextreport.net$request_uri;
}
server {
    server_name nextreport.net;
''' + tls + '''    client_max_body_size 50m;
    location / {
''' + UPSTREAM + '''    }
}
'''
    old = '''server {
    listen 80;
    listen [::]:80;
    server_name nextreport.in www.nextreport.in;
    return 308 https://nextreport.net$request_uri;
}
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name nextreport.in www.nextreport.in;
    ssl_certificate /etc/ssl/nextreport/origin.pem;
    ssl_certificate_key /etc/ssl/nextreport/origin.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 50m;
'''
    for path in LEGACY_ENDPOINTS:
        old += '    location = ' + path + ' {\n' + UPSTREAM + '    }\n'
    old += '''    location / {
        return 308 https://nextreport.net$request_uri;
    }
}
'''
    return net.encode(), old.encode()


def backup_upgrade(original):
    if digest(original) != BACKUP_HASH:
        raise CutoverError('Installed backup helper differs from the reviewed version; no changes made.')
    old = b"Path('/etc/ssl/nextreport'),"
    if original.count(old) != 1:
        raise CutoverError('Backup update guard failed.')
    return original.replace(old, old + b" Path('/etc/nginx/sites-available/nextreport-net'), Path('/etc/ssl/nextreport-net'),")


OWNER_SCRIPT = r'''
async function ownerCommand(c,mode,expected){
 const oldEmail='nextreport.in@gmail.com',newEmail='nextreport.net@gmail.com';
 if(!['inspect','apply','undo'].includes(mode)||!expected||typeof expected.id!=='string'||!Number.isInteger(expected.authVersion))throw Error('Invalid owner operation');
 await c.query(mode==='inspect'?'BEGIN READ ONLY':'BEGIN ISOLATION LEVEL SERIALIZABLE');
 try{
  const r=await c.query('SELECT to_jsonb(u) AS data FROM "User" u WHERE id=$1'+(mode==='inspect'?'':' FOR UPDATE'),[expected.id]);
  if(r.rows.length!==1)throw Error('Existing owner missing');
  const row=r.rows[0].data;
  const summary=await c.query(`SELECT
   (SELECT count(*)::int FROM "Client" WHERE "userId"=$1) AS clients,
   (SELECT count(*)::int FROM "Account" WHERE "userId"=$1 AND provider='google') AS "googleIdentities",
   (SELECT count(*)::int FROM "Report" r JOIN "Client" c ON c.id=r."clientId" WHERE c."userId"=$1) AS reports,
   (SELECT count(*)::int FROM "EmailDelivery" WHERE status='SENDING') AS sending,
   (SELECT count(*)::int FROM "Report" WHERE status='GENERATING') AS generating,
   (SELECT count(*)::int FROM "ScheduledReportRun" WHERE status IN ('PREPARING','GENERATING','SENDING')) AS scheduled`,[row.id]);
  const counts=summary.rows[0];
  if(mode==='undo'){
   // Handle lost acknowledgement of the earlier COMMIT without guessing its outcome.
   if(row.email.toLowerCase()===oldEmail){await c.query('COMMIT');return {changed:false};}
   if(row.email.toLowerCase()!==newEmail||row.authVersion!==expected.authVersion+1)throw Error('Owner changed since cutover; manual recovery required');
   const collision=await c.query('SELECT 1 FROM "User" WHERE lower(email)=$1 AND id<>$2',[oldEmail,row.id]);
   if(collision.rowCount)throw Error('Original email now belongs to another user');
   await c.query('UPDATE "User" SET email=$1,"emailVerified"=$2,"authVersion"="authVersion"+1,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$3',[oldEmail,expected.emailVerified,row.id]);
   await c.query('COMMIT');return {changed:true};
  }
  if(row.email.toLowerCase()!==oldEmail||row.authVersion!==expected.authVersion)throw Error('Owner changed since release preparation');
  const collision=await c.query('SELECT 1 FROM "User" WHERE lower(email)=$1',[newEmail]);
  if(collision.rowCount)throw Error('New Gmail is already registered; no accounts were merged');
  if(counts.sending||counts.generating||counts.scheduled)throw Error('Active reporting or delivery needs to finish before switching');
  const pending=await c.query(`SELECT "payloadJson" FROM "EmailDelivery" WHERE status IN ('PENDING','REVIEW')`);
  const oldTargets=new Set([oldEmail,...['hello','support','billing','demo','contact'].map(name=>name+'@nextreport.in')]);
  for(const message of pending.rows){
   const payload=JSON.parse(message.payloadJson);
   const recipients=['to','cc','bcc'].flatMap(key=>Array.isArray(payload[key])?payload[key]:typeof payload[key]==='string'?[payload[key]]:[]);
   if(recipients.some(value=>oldTargets.has(String(value).trim().toLowerCase())))throw Error('Frozen undelivered email targets an old inbox; review without rewriting its payload');
  }
  const snapshot={id:row.id,authVersion:row.authVersion,emailVerified:row.emailVerified,...counts};
  if(mode==='apply'){
   const changed=await c.query('UPDATE "User" SET email=$1,"emailVerified"=CURRENT_TIMESTAMP,"authVersion"="authVersion"+1,"updatedAt"=CURRENT_TIMESTAMP WHERE id=$2 RETURNING to_jsonb("User") AS data',[newEmail,row.id]);
   const after=changed.rows[0].data;
   for(const key of Object.keys(row))if(!['email','emailVerified','authVersion','updatedAt'].includes(key)&&JSON.stringify(row[key])!==JSON.stringify(after[key]))throw Error('Unrelated account fields changed');
   await c.query('DELETE FROM "PasswordResetToken" WHERE "userId"=$1',[row.id]);
   await c.query('DELETE FROM "VerificationToken" WHERE identifier=$1 OR identifier=$2 OR identifier=$3',[oldEmail,newEmail,'verify-email:'+row.id]);
   await c.query('DELETE FROM "Session" WHERE "userId"=$1',[row.id]);
  }
  await c.query('COMMIT');return snapshot;
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}
}
module.exports={ownerCommand};
if(process.env.NEXTREPORT_OWNER_COMMAND==='1'){
 const {Client}=require(process.argv[1]);
 (async()=>{const c=new Client({connectionString:process.env.DIRECT_URL||process.env.DATABASE_URL});await c.connect();try{process.stdout.write(JSON.stringify(await ownerCommand(c,process.argv[2],JSON.parse(process.argv[3]))));}finally{await c.end();}})().catch(error=>{
  const safe=new Set(['Invalid owner operation','Existing owner missing','Owner changed since cutover; manual recovery required','Original email now belongs to another user','Owner changed since release preparation','New Gmail is already registered; no accounts were merged','Active reporting or delivery needs to finish before switching','Frozen undelivered email targets an old inbox; review without rewriting its payload','Unrelated account fields changed']);
  console.error(safe.has(error.message)?error.message:'Owner database operation failed. No account or credential details displayed.');process.exitCode=1;
 });
}
'''


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, url):
        return None


def http_request(url, *, webhook=False):
    request = urllib.request.Request(url, data=b'{}' if webhook else None, headers={'User-Agent': 'NextReport-Domain-Migration', **({'Content-Type': 'application/json'} if webhook else {})})
    try:
        response = urllib.request.build_opener(NoRedirect).open(request, timeout=20)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        return response.status, response.headers, response.read(3000000)


def public_checks():
    for path in ['/', '/login', '/privacy', '/sitemap.xml', '/robots.txt']:
        status, _, body = http_request('https://nextreport.net'+path)
        if status != 200 or b'nextreport.net' not in body:
            raise CutoverError('Public .net readiness check failed.')
    path = '/__nextreport_domain_migration_probe__?check=1'
    for domain in ['nextreport.in', 'www.nextreport.in', 'www.nextreport.net']:
        status, headers, _ = http_request('https://'+domain+path)
        if status not in [301, 308] or headers.get('Location') != 'https://nextreport.net'+path:
            raise CutoverError('A domain redirect did not preserve its path and query.')
    for domain in ['nextreport.net', 'nextreport.in']:
        status, _, body = http_request('https://'+domain+'/api/payments/webhook', webhook=True)
        if status != 400 or json.loads(body).get('error') != 'Signature mismatch':
            raise CutoverError('Payment endpoint readiness failed; no payment event was submitted.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit', required=True)
    parser.add_argument('--verified-new-inbox', action='store_true')
    args = parser.parse_args()
    if os.geteuid() != 0 or args.commit != COMMIT or not args.verified_new_inbox:
        raise CutoverError('Use the root console, the prepared commit and --verified-new-inbox after verifying the new Gmail.')
    os.umask(0o077)
    locks = []
    for name in ['github-deployment.lock', 'deployment.lock']:
        lock = (CONTROL/name).open('a')
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        locks.append(lock)
    statefile = CONTROL/('net-'+COMMIT+'.json')
    state = json.loads(statefile.read_text())
    prepared = CONTROL/('net-'+COMMIT+'.env')
    release = ROOT/'releases'/COMMIT
    if state.get('status') != 'prepared-only' or state.get('commit') != COMMIT or state.get('release') != str(release):
        raise CutoverError('The expected prepared release state was not found.')
    if digest(ENVFILE.read_bytes()) != state['originalEnvHash'] or digest(prepared.read_bytes()) != state['preparedEnvHash']:
        raise CutoverError('Environment changed since preparation; rebuild/review before switching.')
    if release.is_symlink() or (release/'.git/HEAD').read_text().strip() != COMMIT or not (release/'.next/BUILD_ID').is_file():
        raise CutoverError('Prepared build verification failed.')
    if SITE_IN.read_text().split() != OLD_SITE.split() or 'Migration is not active yet.' not in SITE_NET.read_text():
        raise CutoverError('Nginx configuration differs from the reviewed preparation state.')
    for site in [SITE_IN, SITE_NET]:
        enabled = ENABLED/site.name
        if not enabled.is_symlink() or enabled.resolve() != site:
            raise CutoverError('Expected enabled Nginx sites were not found.')
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    backup = CONTROL/('net-cutover-'+stamp)
    backup.mkdir(mode=0o700)
    logpath = backup/'cutover.log'
    with logpath.open('x') as log:
        def run(command, *, env=None, timeout=60, capture=False):
            result = subprocess.run(command, env=env, stdout=subprocess.PIPE if capture else log, stderr=log, timeout=timeout)
            if result.returncode:
                raise CutoverError('A cutover step failed. Private log: '+str(logpath))
            return result.stdout
        live = run(['systemctl', 'show', 'nextreport', '--property=WorkingDirectory', '--value'], capture=True).decode().strip()
        if live != str(ROOT/'releases'/PREVIOUS):
            raise CutoverError('The live release changed since this cutover was reviewed.')
        envfiles = run(['systemctl', 'show', 'nextreport', '--property=EnvironmentFiles', '--value'], capture=True).decode()
        if str(ENVFILE) not in envfiles:
            raise CutoverError('The service does not use the expected environment file.')
        def parse(path):
            return json.loads(run([NODE, '-e', 'process.stdout.write(JSON.stringify(require("node:util").parseEnv(require("node:fs").readFileSync(process.argv[1],"utf8"))))', str(path)], capture=True))
        oldsettings, newsettings = parse(ENVFILE), parse(prepared)
        # Only reviewed origin, notification and administrator fields may differ.
        allowed = {'NEXTAUTH_URL','AUTH_URL','NEXT_PUBLIC_APP_URL','NEXTREPORT_APP_ORIGIN','ADMIN_EMAILS','SOCIAL_PROOF_USER_EMAIL','CONTACT_NOTIFY_EMAILS','DEMO_NOTIFY_EMAILS','NEWSLETTER_NOTIFY_EMAILS','SUPPORT_NOTIFY_EMAILS','BILLING_NOTIFY_EMAILS','REPORTS_NOTIFY_EMAILS','SIGNUP_NOTIFY_EMAILS','SUBSCRIPTION_NOTIFY_EMAILS','TEMPLATE_NOTIFY_EMAILS'}
        if any(oldsettings.get(k) != newsettings.get(k) for k in set(oldsettings)|set(newsettings) if k not in allowed):
            raise CutoverError('A protected configuration value changed; no cutover attempted.')
        if newsettings.get('NEXTAUTH_URL') != 'https://nextreport.net' or not newsettings.get('RESEND_API_KEY') or not newsettings.get('RAZORPAY_WEBHOOK_SECRET'):
            raise CutoverError('New domain configuration checks failed.')
        assets = {}
        for source, (target, checksum) in OPERATIONS.items():
            data = (release/'scripts/deploy'/source).read_bytes()
            if digest(data) != checksum:
                raise CutoverError('An operations helper differs from its reviewed checksum.')
            assets[OPS/target] = (data, 0o644)
        assets[OPS/'backup.py'] = (backup_upgrade((OPS/'backup.py').read_bytes()), 0o644)
        net, old = site_configurations()
        assets.update({ENVFILE: (prepared.read_bytes(), 0o600), SITE_NET: (net, 0o644), SITE_IN: (old, 0o644), OVERRIDE: (('[Service]\nWorkingDirectory='+str(release)+'\nExecStart=\nExecStart='+NODE+' '+str(release/'node_modules/next/dist/bin/next')+' start --hostname 127.0.0.1 --port 3001\n').encode(), 0o644)})
        deployment_state = CONTROL/'deployment-current.json'
        paths = [*assets, deployment_state, statefile]
        snapshots = {}
        for index, path in enumerate(paths):
            if path.is_symlink() or (path.exists() and not path.is_file()):
                raise CutoverError('A protected file is not a regular file.')
            if path.exists():
                stat = path.stat()
                snapshots[path] = (path.read_bytes(), stat.st_mode & 0o777, stat.st_uid, stat.st_gid)
                atomic(backup/('file-'+str(index)), snapshots[path][0], 0o600)
            else:
                snapshots[path] = None
        atomic(backup/'files.json', (json.dumps({str(path): {'snapshot': 'file-'+str(i), 'mode': value[1], 'uid':value[2], 'gid':value[3]} if value else None for i,(path,value) in enumerate(snapshots.items())}, indent=2)+'\n').encode(), 0o600)
        timer_states = {}
        for job in JOBS:
            unit = 'nextreport-'+job+'.timer'
            active = run(['systemctl','show',unit,'--property=ActiveState','--value'], capture=True).decode().strip()
            timer_states[unit] = active == 'active'
        atomic(backup/'timers.json', json.dumps(timer_states).encode(), 0o600)
        db_env = {**os.environ, **oldsettings, 'NEXTREPORT_OWNER_COMMAND':'1', 'PATH':'/opt/nextreport/node/bin:/usr/bin:/bin'}
        db_env.pop('PGOPTIONS', None)
        expected = state['owner']
        def owner(mode, value):
            return json.loads(run(['/usr/sbin/runuser','-u','nextreport','--',NODE,'-e',OWNER_SCRIPT,str(release/'node_modules/pg'),mode,json.dumps(value)], env=db_env, capture=True))
        print('Checking backup freshness and live owner identity...', flush=True)
        run(['/usr/sbin/runuser','-u','nextreport','--','/usr/bin/python3',str(OPS/'backup-gate.py')])
        owner('inspect', expected)
        print('Private recovery snapshots: '+str(backup), flush=True)
        owner_attempted, changed = False, False
        try:
            print('Pausing scheduled timers and checking for work in progress...', flush=True)
            for unit, active in timer_states.items():
                if active:run(['systemctl','stop',unit])
            for job in JOBS:
                status = run(['systemctl','show','nextreport-'+job+'.service','--property=ActiveState','--value'], capture=True).decode().strip()
                if status not in ['inactive','failed']:
                    raise CutoverError('A background service is still active. Timers will be restored; retry after it finishes.')
            expected = owner('inspect', expected)
            atomic(backup/'owner.json', json.dumps(expected).encode(), 0o600)
            run(['nginx','-t'])
            print('Activating the prepared app, .net origin and legacy forwarding...', flush=True)
            changed = True
            for path, (data, mode) in assets.items():
                atomic(path, data, mode)
            run(['nginx','-t'])
            run(['systemctl','daemon-reload'])
            run(['systemctl','restart','nextreport'], timeout=120)
            run(['/usr/bin/python3',str(OPS/'wait-ready.py')], timeout=75)
            run(['systemctl','reload','nginx'])
            print('Checking public pages, redirects and both webhook endpoints...', flush=True)
            for attempt in range(5):
                try:
                    public_checks()
                    break
                except Exception:
                    if attempt == 4:raise
                    time.sleep(2)
            print('Moving the existing owner email without changing its ID or connected accounts...', flush=True)
            owner_attempted = True
            owner('apply', expected)
            state.update(status='active', activatedAt=stamp, rollbackDirectory=str(backup))
            atomic(statefile, (json.dumps(state, indent=2)+'\n').encode(), 0o600)
            atomic(deployment_state, (json.dumps({'activatedAt':stamp,'commit':COMMIT,'previousOverride':snapshots[OVERRIDE][0].decode() if snapshots[OVERRIDE] else None,'activeOverride':assets[OVERRIDE][0].decode()}, indent=2)+'\n').encode(), 0o600)
        except Exception as failure:
            rollback_errors = []
            if owner_attempted:
                try:owner('undo', expected)
                except Exception:rollback_errors.append('owner identity')
            if changed and not rollback_errors:
                for path, value in snapshots.items():
                    try:
                        if value:
                            atomic(path, value[0], value[1]);os.chown(path,value[2],value[3])
                        else:path.unlink(missing_ok=True)
                    except Exception:rollback_errors.append('configuration restore')
                for command in [['nginx','-t'],['systemctl','daemon-reload'],['systemctl','restart','nextreport'],['/usr/bin/python3',str(OPS/'wait-ready.py')],['systemctl','reload','nginx']]:
                    try:run(command,timeout=120)
                    except Exception:rollback_errors.append('service restore')
            if not rollback_errors:
                for unit, active in timer_states.items():
                    if active:
                        try:run(['systemctl','start',unit])
                        except Exception:rollback_errors.append('timer restore')
            if rollback_errors:
                raise CutoverError('ROLLBACK NEEDS ATTENTION: '+', '.join(sorted(set(rollback_errors)))+'. Private recovery directory: '+str(backup))
            raise CutoverError('CUTOVER STOPPED; previous .in configuration and timers restored. Private log: '+str(logpath)) from failure
        timer_errors = []
        for unit, active in timer_states.items():
            if active:
                try:run(['systemctl','start',unit])
                except Exception:timer_errors.append(unit)
        print('NET DOMAIN ACTIVE. Public HTTPS, canonical pages, redirects and webhook rejection checks passed.')
        print('Owner email: nextreport.net@gmail.com. Existing User ID, Google connection, clients, reports and plan preserved.')
        print('Legacy payment and deletion URLs retain direct proxy routes. Both payment endpoints were checked; normal scheduled activity resumed.')
        print('Next: sign in on .net, update the existing Razorpay webhook URL, then finish provider branding and mail checks.')
        print('Private rollback snapshots: '+str(backup))
        if timer_errors:
            raise CutoverError('Cutover is active; these timers need attention: '+', '.join(timer_errors))

if __name__ == '__main__':
    try:main()
    except Exception as error:
        print('STOP: '+(str(error) if isinstance(error,CutoverError) else type(error).__name__)+'. No secrets displayed.')
        raise SystemExit(1)
