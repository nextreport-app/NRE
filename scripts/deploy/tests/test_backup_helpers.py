import datetime
import importlib.util
import os
from pathlib import Path
import unittest
from unittest.mock import patch
ROOT = Path(__file__).resolve().parent.parent


def module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / name)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


class BackupIsolationTests(unittest.TestCase):
    def test_database_credentials_are_decoded_in_environment_not_arguments(self):
        backup = module('hostinger-backup.py')
        env = backup.pg_environment({'DIRECT_URL':'postgresql://postgres.project:password%40with%3Asymbols@pooler.example:5432/postgres'})
        self.assertEqual(env['PGPASSWORD'], 'password@with:symbols')
        self.assertEqual(env['PGPORT'], '5432')
        self.assertEqual(env['PGSSLMODE'], 'require')
        self.assertNotIn('DATABASE_URL', env)

    def test_restore_never_inherits_production_database_settings(self):
        restore = module('hostinger-backup-restore.py')
        with patch.dict(os.environ, {'PGHOST':'production.example', 'PGPASSWORD':'private-production', 'DATABASE_URL':'private-production-url'}):
            env = restore.local_environment(Path('/private/local/socket'))
        self.assertEqual(env['PGHOST'], '/private/local/socket')
        self.assertEqual(env['PGDATABASE'], 'nextreport_restore_check')
        self.assertNotIn('PGPASSWORD', env)
        self.assertNotIn('DATABASE_URL', env)

    def test_cleanup_requires_matching_recent_verified_restore(self):
        gate = module('hostinger-backup-gate.py')
        now = datetime.datetime.now(datetime.timezone.utc)
        state = {'createdAt':now.isoformat(), 'encryptedSha256':'a'*64, 'restoredSha256':'a'*64, 'offServerVerified':True, 'restoreVerified':True}
        self.assertTrue(gate.healthy(state, now))
        for field, value in [('createdAt',(now-datetime.timedelta(hours=9)).isoformat()), ('restoredSha256','b'*64), ('offServerVerified',False), ('restoreVerified',False)]:
            self.assertFalse(gate.healthy({**state,field:value}, now))
        self.assertFalse(gate.healthy({}, now))


if __name__ == '__main__':
    unittest.main()
