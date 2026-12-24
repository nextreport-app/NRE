import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import patch
ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('activate_net',ROOT/'hostinger-activate-net.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

def historical_backup():
    # Keep the cutover's fixed input independent of current retention changes.
    return (ROOT/'tests/fixtures/backup-before-net.txt').read_bytes()

class ActivationTests(unittest.TestCase):
    def test_redirects_keep_path_query_and_explicit_machine_callbacks(self):
        net,old=m.site_configurations();net=net.decode();old=old.decode()
        self.assertIn('return 308 https://nextreport.net$request_uri;',old)
        self.assertIn('server_name nextreport.net;',net)
        self.assertIn('server_name www.nextreport.net;',net)
        self.assertIn('client_max_body_size 50m;',net)
        self.assertIn('proxy_set_header X-Real-IP $remote_addr;',net)
        for endpoint in m.LEGACY_ENDPOINTS:self.assertIn('location = '+endpoint+' {',old)
        self.assertNotIn('/api/auth/callback',old)
        self.assertNotIn('nextreport.in;',net)

    def test_backup_upgrade_is_byte_guarded_and_includes_both_domain_certificates(self):
        original=historical_backup();new=m.backup_upgrade(original)
        self.assertEqual(m.digest(new),'d13848551952432ab35521a2b951913a090fcc35c2e7aaeb1c82410ed5933547')
        for value in [b"Path('/etc/ssl/nextreport-net')",b"Path('/etc/ssl/nextreport')",b"Path('/etc/nginx/sites-available/nextreport-net')"]:
            self.assertIn(value,new)
            self.assertIn(value,(ROOT/'hostinger-backup.py').read_bytes())
        with self.assertRaises(m.CutoverError):m.backup_upgrade(original+b'\n#unreviewed')

    def simulate(self, failure=None):
        temporary=tempfile.TemporaryDirectory();self.addCleanup(temporary.cleanup)
        base=Path(temporary.name);root=base/'app';control=root/'control';ops=root/'ops';control.mkdir(parents=True);ops.mkdir()
        sitein=base/'sites'/'nextreport';sitenet=base/'sites'/'nextreport-net';sitein.parent.mkdir()
        enabled=base/'enabled';enabled.mkdir()
        sitein.write_text(m.OLD_SITE);sitenet.write_text('Migration is not active yet.')
        for site in [sitein,sitenet]:(enabled/site.name).symlink_to(site)
        envfile=control/'production.hostinger.env';envfile.write_text('old settings')
        prepared=control/('net-'+m.COMMIT+'.env');prepared.write_text('new settings')
        statefile=control/('net-'+m.COMMIT+'.json')
        release=root/'releases'/m.COMMIT;(release/'.git').mkdir(parents=True);(release/'.git/HEAD').write_text(m.COMMIT)
        (release/'.next').mkdir();(release/'.next/BUILD_ID').write_text('rehearsal')
        (release/'scripts/deploy').mkdir(parents=True)
        for source,(target,_) in m.OPERATIONS.items():
            original = ROOT/'tests/fixtures/wait-ready-at-net.txt' if source == 'hostinger-wait-ready.py' else ROOT/source
            (release/'scripts/deploy'/source).write_bytes(original.read_bytes());(ops/target).write_text('old helper')
        (ops/'backup.py').write_bytes(historical_backup())
        override=base/'release.conf';override.write_text('old override')
        expected={'id':'owner-id','authVersion':2,'clients':1,'reports':4,'googleIdentities':1,'emailVerified':None}
        state={'status':'prepared-only','commit':m.COMMIT,'release':str(release),'originalEnvHash':m.digest(envfile.read_bytes()),'preparedEnvHash':m.digest(prepared.read_bytes()),'owner':expected}
        statefile.write_text(json.dumps(state));before={p:p.read_bytes() for p in [envfile,sitein,sitenet,override,ops/'cron-runner.mjs',ops/'wait-ready.py',ops/'backup.py',statefile]}
        oldsettings={'NEXTAUTH_URL':'https://nextreport.in','DATABASE_URL':'synthetic-only','RESEND_API_KEY':'same-synthetic','RAZORPAY_WEBHOOK_SECRET':'same-synthetic'}
        newsettings={**oldsettings,'NEXTAUTH_URL':'https://nextreport.net'}
        model=types.SimpleNamespace(owner=False,commands=[],restoring=False,sites=(sitein,sitenet),envfile=envfile,before=before,statefile=statefile,control=control)
        def subprocess_run(command,**kwargs):
            model.commands.append(command)
            value=b''
            if command[:3]==['systemctl','show','nextreport']:
                value=(str(root/'releases'/m.PREVIOUS) if '--property=WorkingDirectory' in command else str(envfile)+' (ignore_errors=no)').encode()
            elif command[:2]==['systemctl','show']:
                value=b'active' if command[2].endswith('.timer') else b'inactive'
            elif command[0]==m.NODE:
                value=json.dumps(oldsettings if command[-1]==str(envfile) else newsettings).encode()
            elif m.OWNER_SCRIPT in command:
                mode=command[-2]
                if mode=='apply':
                    model.owner=True
                    if failure in ['owner-ack','owner-undo']:return types.SimpleNamespace(returncode=1,stdout=b'')
                if mode=='undo':
                    if failure=='owner-undo':return types.SimpleNamespace(returncode=1,stdout=b'')
                    model.owner=False
                value=json.dumps(expected).encode()
            return types.SimpleNamespace(returncode=0,stdout=value)
        def public_checks():
            self.assertEqual(envfile.read_text(),'new settings')
            self.assertIn('location = /api/payments/webhook',sitein.read_text())
            if failure=='public':raise m.CutoverError('Synthetic edge failure')
        names={'ROOT':root,'CONTROL':control,'OPS':ops,'ENVFILE':envfile,'OVERRIDE':override,'SITE_IN':sitein,'SITE_NET':sitenet,'ENABLED':enabled}
        with contextlib.ExitStack() as stack:
            for name,value in names.items():stack.enter_context(patch.object(m,name,value))
            stack.enter_context(patch.object(m.os,'geteuid',return_value=0));stack.enter_context(patch.object(m.fcntl,'flock'))
            stack.enter_context(patch.object(m.subprocess,'run',side_effect=subprocess_run));stack.enter_context(patch.object(m,'public_checks',side_effect=public_checks));stack.enter_context(patch.object(m.time,'sleep'))
            stack.enter_context(patch('sys.argv',['activate','--commit',m.COMMIT,'--verified-new-inbox']))
            with contextlib.redirect_stdout(io.StringIO()):
                if failure:
                    with self.assertRaisesRegex(m.CutoverError,'ROLLBACK NEEDS ATTENTION' if failure=='owner-undo' else 'previous .in configuration'):m.main()
                else:m.main()
        return model

    def test_success_changes_only_reviewed_files_and_records_active_state(self):
        model=self.simulate()
        self.assertTrue(model.owner)
        self.assertEqual(json.loads(model.statefile.read_text())['status'],'active')
        self.assertEqual(model.envfile.read_text(),'new settings')
        self.assertEqual(model.envfile.stat().st_mode & 0o777,0o600)
        self.assertTrue(any(c[:2]==['systemctl','start'] and c[-1]=='nextreport-scheduler.timer' for c in model.commands))
        self.assertFalse(any(c[:2]==['systemctl','enable'] for c in model.commands))

    def test_public_failure_restores_every_file_and_timer_before_owner_change(self):
        model=self.simulate('public')
        self.assertFalse(model.owner)
        for path,data in model.before.items():self.assertEqual(path.read_bytes(),data)
        self.assertTrue(any(c[-1]=='nextreport-backup.timer' and c[:2]==['systemctl','start'] for c in model.commands))

    def test_lost_database_acknowledgement_runs_guarded_owner_undo_and_file_rollback(self):
        model=self.simulate('owner-ack')
        self.assertFalse(model.owner)
        self.assertTrue(any(m.OWNER_SCRIPT in c and c[-2]=='undo' for c in model.commands))
        for path,data in model.before.items():self.assertEqual(path.read_bytes(),data)

    def test_failed_owner_undo_keeps_working_net_config_and_timers_paused(self):
        model=self.simulate('owner-undo')
        self.assertTrue(model.owner)
        self.assertEqual(model.envfile.read_text(),'new settings')
        self.assertFalse(any(c[:2]==['systemctl','start'] for c in model.commands))

    def test_unsigned_payment_is_rejected_on_old_and_new_domains(self):
        calls=[]
        def fetch(url,webhook=False):
            calls.append((url,webhook))
            if webhook:return 400,{},b'{"error":"Signature mismatch"}'
            if '__nextreport_' in url:
                return 308,{'Location':'https://nextreport.net/__nextreport_domain_migration_probe__?check=1'},b''
            return 200,{},b'nextreport.net'
        with patch.object(m,'http_request',side_effect=fetch):m.public_checks()
        self.assertEqual([url for url,post in calls if post],['https://nextreport.net/api/payments/webhook','https://nextreport.in/api/payments/webhook'])
        with patch.object(m,'http_request',return_value=(200,{},b'wrong app')):
            with self.assertRaises(m.CutoverError):m.public_checks()

if __name__=='__main__':unittest.main()
