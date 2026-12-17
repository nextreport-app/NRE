import importlib.util
from pathlib import Path
import unittest

path = Path(__file__).resolve().parent.parent / 'hostinger-apply-reporting-desk.py'
spec = importlib.util.spec_from_file_location('reporting_migration', path)
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)


class ReportingMigrationTests(unittest.TestCase):
    def test_only_the_reviewed_additive_migration_can_be_pending(self):
        applied = [{'migration_name': 'old', 'finished_at': 'done', 'rolled_back_at': None}]
        self.assertTrue(helper.validate_pending(applied, ['old', helper.MIGRATION], 'checksum'))
        with self.assertRaisesRegex(RuntimeError, 'Other migrations'):
            helper.validate_pending(applied, ['old', helper.MIGRATION, 'unreviewed'], 'checksum')

    def test_failed_or_newer_database_history_blocks_application(self):
        with self.assertRaisesRegex(RuntimeError, 'earlier migration'):
            helper.validate_pending([{'migration_name': 'old', 'finished_at': None, 'rolled_back_at': None}], ['old', helper.MIGRATION], 'checksum')
        with self.assertRaisesRegex(RuntimeError, 'newer'):
            helper.validate_pending([{'migration_name': 'future', 'finished_at': 'done', 'rolled_back_at': None}], [helper.MIGRATION], 'checksum')

    def test_retry_is_read_only_when_the_matching_migration_already_exists(self):
        row = {'migration_name': helper.MIGRATION, 'finished_at': 'done', 'rolled_back_at': None, 'checksum': 'expected'}
        self.assertFalse(helper.validate_pending([row], [helper.MIGRATION], 'expected'))
        with self.assertRaisesRegex(RuntimeError, 'checksum'):
            helper.validate_pending([row], [helper.MIGRATION], 'different')


if __name__ == '__main__':
    unittest.main()
