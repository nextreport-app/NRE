import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('net_release', Path(__file__).resolve().parent.parent/'hostinger-prepare-net-release.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class PreparedSettingsTests(unittest.TestCase):
    def test_all_internal_channels_use_new_inbox_without_changing_credentials(self):
        settings = {'ADMIN_EMAILS':'nextreport.in@gmail.com,staff@example.com','AUTH_SECRET':'unchanged','DATABASE_URL':'unchanged','SOCIAL_PROOF_USER_EMAIL':'nextreport.in@gmail.com'}
        changes=m.replacements(settings)
        self.assertEqual(changes['ADMIN_EMAILS'],'nextreport.net@gmail.com,staff@example.com')
        self.assertEqual(changes['SOCIAL_PROOF_USER_EMAIL'],m.NEW_OWNER)
        self.assertTrue(all(changes[key]==m.NEW_OWNER for key in m.NOTIFICATIONS))
        self.assertNotIn('AUTH_SECRET',changes)
        self.assertNotIn('DATABASE_URL',changes)
        self.assertNotIn('RESEND_API_KEY',changes)
        self.assertNotIn('RAZORPAY_WEBHOOK_SECRET',changes)
        self.assertNotIn('SOCIAL_PROOF_USER_EMAIL',m.replacements({'SOCIAL_PROOF_USER_EMAIL':'someone@example.com'}))

    @unittest.skipUnless(shutil.which('node'),'Node required')
    def test_environment_round_trip_preserves_unrelated_quoted_multiline_material(self):
        raw='''# Preserve private values verbatim.
AUTH_SECRET="a#b$c=with spaces"
MULTILINE="first
second"
NEXTAUTH_URL="https://nextreport.in"
export AUTH_URL=https://nextreport.in
ADMIN_EMAILS="nextreport.in@gmail.com"
'''
        with tempfile.TemporaryDirectory() as folder, patch.object(m,'NODE',shutil.which('node')):
            original=Path(folder)/'old.env';original.write_text(raw)
            parsed=m.parse_settings(original)
            prepared=Path(folder)/'new.env';prepared.write_text(m.render_settings(raw,m.replacements(parsed)))
            self.assertEqual(m.parse_settings(prepared),{**parsed,**m.replacements(parsed)})
            self.assertIn('AUTH_SECRET="a#b$c=with spaces"',prepared.read_text())
            self.assertEqual(prepared.read_text().count('NEXTAUTH_URL='),1)

    def test_injected_values_rejected_before_file_write(self):
        for changes in [{'NEXTAUTH_URL':'https://example.com\nAUTH_SECRET=changed'},{'BAD\nKEY':'value'},{'ADMIN_EMAILS':'email"quoted'}]:
            with self.assertRaises(m.PreparationError):m.render_settings('',changes)

    def test_private_state_permissions_and_no_overwrite_of_live_env(self):
        with tempfile.TemporaryDirectory() as folder:
            p=Path(folder)/'state.json';m.atomic(p,b'{}')
            self.assertEqual(p.stat().st_mode & 0o777,0o600)
            m.atomic(p,b'{"prepared":true}')
            self.assertEqual(json.loads(p.read_text()),{'prepared':True})

    def test_owner_probe_is_read_only_and_does_not_reassign_provider_identity(self):
        self.assertIn('BEGIN READ ONLY',m.OWNER_CHECK)
        self.assertNotIn('UPDATE ',m.OWNER_CHECK)
        self.assertNotIn('INSERT ',m.OWNER_CHECK)
        self.assertNotIn('DELETE ',m.OWNER_CHECK)
        self.assertNotIn('access_token',m.OWNER_CHECK)
        self.assertNotIn('refresh_token',m.OWNER_CHECK)

if __name__=='__main__':unittest.main()
